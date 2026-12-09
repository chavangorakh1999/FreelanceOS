import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MeetingNoteKind, MeetingSource, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { BrandingService } from '../account/branding.service';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth';
import { DomainError, notFound } from '../common/errors';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { renderRequirementsHtml } from '../documents/html';
import { PdfService } from '../documents/pdf.service';
import { FILE_STORAGE, FileStorage } from '../library/storage';
import { PrismaService } from '../prisma/prisma.service';
import { draft, schemas } from './ai';
import { clock, Segment, speakerLabel, transcribe } from './transcription';

export interface AudioUpload { buffer: Buffer; originalname: string; size: number; mimetype: string }
export interface CreateMeeting { title: string; occurredAt?: Date; clientId?: string; projectId?: string; engagementId?: string; transcript?: string; recorded?: boolean; speakers?: number; splitChannels?: boolean }
export interface UpdateMeeting { title?: string; occurredAt?: Date; clientId?: string | null; projectId?: string | null; engagementId?: string | null; speakerNames?: Record<string, string>; transcript?: string }

/** A job still "running" after this long died with its process (a deploy or crash); it is shown as failed so it can be retried. */
const STALE_MS = 30 * 60_000;
const MAX_TRANSCRIPT_CHARS = 600_000;

/** What the bytes are, from their first few, so a renamed file can't pass as audio. */
function audioType(b: Buffer): string | null {
  const s = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (s(0, 4) === 'OggS') return 'audio/ogg';
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return 'audio/wav';
  if (s(0, 4) === 'fLaC') return 'audio/flac';
  if (s(4, 8) === 'ftyp') return 'audio/mp4';
  if (s(0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return 'audio/mpeg';
  return null;
}
const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3' };

const LIST_SELECT = {
  id: true, title: true, occurredAt: true, source: true, status: true, durationSec: true, error: true, createdAt: true, updatedAt: true, audioKey: true,
  client: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, engagement: { select: { id: true, title: true } },
  notes: { select: { kind: true, status: true, updatedAt: true } },
} satisfies Prisma.MeetingSelect;
type ListRow = Prisma.MeetingGetPayload<{ select: typeof LIST_SELECT }>;

/**
 * Meetings: a recording (made in the browser or uploaded) is transcribed by ElevenLabs Scribe, or a transcript is
 * pasted; Claude then drafts a requirements document or a proposal breakdown from it. Transcription and drafting run
 * in the background; the screens poll. Nothing here is shown to clients: drafts become client-facing only through
 * the proposal and the PDF the freelancer chooses to send.
 */
@Injectable()
export class MeetingsService {
  private readonly log = new Logger('Meetings');
  private anthropic: Anthropic | null = null;
  /** Background jobs in flight, so tests (and a graceful shutdown) can wait for them. */
  readonly running = new Set<Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pdf: PdfService,
    private readonly branding: BrandingService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(ENV) private readonly env: Env,
  ) {}

  capabilities() {
    return { transcription: !!this.env.elevenLabs, ai: !!this.env.ai, maxUploadMb: Math.floor(this.env.maxMeetingBytes / 1024 / 1024) };
  }

  async list(a: AuthContext, q: { clientId?: string; projectId?: string; engagementId?: string }) {
    const rows = await this.prisma.meeting.findMany({
      where: { workspaceId: a.workspaceId, clientId: q.clientId, projectId: q.projectId, engagementId: q.engagementId },
      orderBy: { occurredAt: 'desc' }, take: 200, select: LIST_SELECT,
    });
    return rows.map((m) => this.summary(m));
  }

  async create(a: AuthContext, file: AudioUpload | undefined, dto: CreateMeeting) {
    const links = await this.links(a, dto);
    const base = { workspaceId: a.workspaceId, createdById: a.userId, title: dto.title, occurredAt: dto.occurredAt ?? new Date(), ...links };
    let meeting;
    if (file) {
      const cfg = this.env.elevenLabs;
      if (!cfg) throw new DomainError('TRANSCRIPTION_OFF', 'Transcription is not set up on this server (ELEVENLABS_API_KEY). Paste a transcript instead.', 422);
      if (file.size > this.env.maxMeetingBytes) throw new DomainError('FILE_TOO_LARGE', `Recordings can be up to ${this.capabilities().maxUploadMb} MB.`, 413);
      const mime = audioType(file.buffer);
      if (!mime) throw new DomainError('NOT_AUDIO', 'That file is not a recording we can read. Use WebM, MP3, M4A, WAV, OGG or FLAC.', 415);
      const key = `meetings/${a.workspaceId}/${randomUUID()}.${EXT[mime]}`;
      await this.storage.put(key, file.buffer);
      meeting = await this.prisma.meeting.create({ data: { ...base, source: dto.recorded ? MeetingSource.RECORDED : MeetingSource.UPLOADED, status: 'TRANSCRIBING', audioKey: key, audioMime: mime, audioBytes: file.size, speakerCount: dto.speakers ?? null, splitChannels: !!dto.splitChannels } });
    } else {
      const text = dto.transcript?.trim() ?? '';
      if (text.length < 20) throw new DomainError('TRANSCRIPT_REQUIRED', 'Add a recording, or paste the meeting transcript.', 422);
      if (text.length > MAX_TRANSCRIPT_CHARS) throw new DomainError('TRANSCRIPT_TOO_LONG', 'That transcript is too long for one meeting. Split it into parts.', 422);
      meeting = await this.prisma.meeting.create({ data: { ...base, source: MeetingSource.PASTED, status: 'READY', transcript: text } });
    }
    await this.audit.record(this.prisma, { workspaceId: a.workspaceId, actorId: a.userId, action: 'meeting.created', targetType: 'meeting', targetId: meeting.id, ip: a.ip, metadata: { source: meeting.source } });
    if (meeting.status === 'TRANSCRIBING') this.background(this.transcribe(meeting.id));
    return this.get(a, meeting.id);
  }

  async get(a: AuthContext, id: string) {
    const m = await this.prisma.meeting.findFirst({
      where: { id, workspaceId: a.workspaceId },
      include: { client: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, engagement: { select: { id: true, title: true } }, notes: true },
    });
    if (!m) throw notFound('Meeting');
    const stale = (d: Date) => Date.now() - d.getTime() > STALE_MS;
    return {
      ...this.summary(m),
      transcript: m.transcript, segments: (m.segments as Segment[] | null) ?? null, speakerNames: m.speakerNames as Record<string, string>, language: m.language,
      audio: m.audioKey ? { mime: m.audioMime, bytes: m.audioBytes } : null,
      notes: m.notes.map((n) => ({
        kind: n.kind, status: n.status === 'GENERATING' && stale(n.updatedAt) ? 'FAILED' : n.status, content: n.content, edited: n.edited, model: n.model,
        error: n.status === 'GENERATING' && stale(n.updatedAt) ? 'Drafting was interrupted. Draft it again.' : n.error, updatedAt: n.updatedAt,
      })),
    };
  }

  async update(a: AuthContext, id: string, dto: UpdateMeeting) {
    const m = await this.must(a, id);
    if (dto.transcript !== undefined && m.source !== 'PASTED') throw new DomainError('TRANSCRIPT_LOCKED', 'Only a pasted transcript can be edited. Rename speakers instead.', 409);
    const links = dto.clientId !== undefined || dto.projectId !== undefined || dto.engagementId !== undefined
      ? await this.links(a, { clientId: dto.clientId ?? undefined, projectId: dto.projectId ?? undefined, engagementId: dto.engagementId ?? undefined }) : {};
    const names = dto.speakerNames ? Object.fromEntries(Object.entries(dto.speakerNames).filter(([k, v]) => /^speaker_\d+$/.test(k) && typeof v === 'string').map(([k, v]) => [k, v.trim().slice(0, 60)])) : undefined;
    await this.prisma.meeting.update({
      where: { id: m.id },
      data: { title: dto.title, occurredAt: dto.occurredAt, ...links, ...(names ? { speakerNames: names } : {}), ...(dto.transcript !== undefined ? { transcript: dto.transcript.trim().slice(0, MAX_TRANSCRIPT_CHARS) } : {}) },
    });
    return this.get(a, id);
  }

  async remove(a: AuthContext, id: string) {
    const m = await this.must(a, id);
    await this.prisma.meeting.delete({ where: { id: m.id } });
    if (m.audioKey) await this.storage.delete(m.audioKey).catch((e: Error) => this.log.warn(`could not delete recording ${m.id}: ${e.message}`));
    await this.audit.record(this.prisma, { workspaceId: a.workspaceId, actorId: a.userId, action: 'meeting.deleted', targetType: 'meeting', targetId: m.id, ip: a.ip });
  }

  /** Keeps the transcript and drafts; the recording itself is gone for good. */
  async removeAudio(a: AuthContext, id: string) {
    const m = await this.must(a, id);
    if (!m.audioKey) return this.get(a, id);
    if (m.status === 'TRANSCRIBING') throw new DomainError('STILL_TRANSCRIBING', 'Wait until the transcript is ready, then delete the recording.', 409);
    await this.prisma.meeting.update({ where: { id: m.id }, data: { audioKey: null, audioMime: null, audioBytes: null } });
    await this.storage.delete(m.audioKey).catch((e: Error) => this.log.warn(`could not delete recording ${m.id}: ${e.message}`));
    await this.audit.record(this.prisma, { workspaceId: a.workspaceId, actorId: a.userId, action: 'meeting.recording_deleted', targetType: 'meeting', targetId: m.id, ip: a.ip });
    return this.get(a, id);
  }

  async audio(a: AuthContext, id: string) {
    const m = await this.must(a, id);
    if (!m.audioKey) throw notFound('Recording');
    return { buffer: await this.storage.get(m.audioKey), mime: m.audioMime ?? 'application/octet-stream', filename: `${m.title.replace(/[^\w\- ]+/g, '').trim() || 'meeting'}.${EXT[m.audioMime ?? ''] ?? 'bin'}` };
  }

  async retry(a: AuthContext, id: string) {
    const m = await this.must(a, id);
    const stuck = m.status === 'TRANSCRIBING' && Date.now() - m.updatedAt.getTime() > STALE_MS;
    if (!m.audioKey || (m.status !== 'FAILED' && !stuck)) throw new DomainError('NOTHING_TO_RETRY', 'This meeting is not waiting on a failed transcription.', 409);
    if (!this.env.elevenLabs) throw new DomainError('TRANSCRIPTION_OFF', 'Transcription is not set up on this server (ELEVENLABS_API_KEY).', 422);
    await this.prisma.meeting.update({ where: { id: m.id }, data: { status: 'TRANSCRIBING', error: null } });
    this.background(this.transcribe(m.id));
    return this.get(a, id);
  }

  async generate(a: AuthContext, id: string, kind: MeetingNoteKind) {
    if (!this.env.ai) throw new DomainError('AI_OFF', 'AI drafting is not set up on this server (ANTHROPIC_API_KEY).', 422);
    const m = await this.must(a, id);
    if (m.status !== 'READY' || !m.transcript?.trim()) throw new DomainError('NO_TRANSCRIPT', 'The transcript is not ready yet.', 409);
    const existing = await this.prisma.meetingNote.findUnique({ where: { meetingId_kind: { meetingId: m.id, kind } } });
    if (existing?.status === 'GENERATING' && Date.now() - existing.updatedAt.getTime() < STALE_MS) throw new DomainError('ALREADY_DRAFTING', 'This draft is already being written.', 409);
    const data = { status: 'GENERATING' as const, error: null, createdById: a.userId };
    await this.prisma.meetingNote.upsert({ where: { meetingId_kind: { meetingId: m.id, kind } }, create: { workspaceId: a.workspaceId, meetingId: m.id, kind, ...data }, update: data });
    await this.audit.record(this.prisma, { workspaceId: a.workspaceId, actorId: a.userId, action: 'meeting.draft_requested', targetType: 'meeting', targetId: m.id, ip: a.ip, metadata: { kind } });
    this.background(this.draft(m.id, kind));
    return this.get(a, id);
  }

  /** Saves the freelancer's edits over the draft; the shape is checked the same way an AI answer is. */
  async saveNote(a: AuthContext, id: string, kind: MeetingNoteKind, content: unknown) {
    const m = await this.must(a, id);
    const note = await this.prisma.meetingNote.findUnique({ where: { meetingId_kind: { meetingId: m.id, kind } } });
    if (!note || note.status !== 'READY') throw new DomainError('NO_DRAFT', 'There is no finished draft to edit.', 409);
    const parsed = (kind === 'REQUIREMENTS' ? schemas.RequirementsSchema : schemas.BreakdownSchema).safeParse(content);
    if (!parsed.success) throw new DomainError('VALIDATION_FAILED', 'Some fields are missing or the wrong type.', 400, parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`));
    await this.prisma.meetingNote.update({ where: { id: note.id }, data: { content: parsed.data as Prisma.InputJsonValue, edited: true } });
    return this.get(a, id);
  }

  async requirementsPdf(a: AuthContext, id: string) {
    const m = await this.prisma.meeting.findFirst({ where: { id, workspaceId: a.workspaceId }, include: { client: { select: { name: true } }, notes: { where: { kind: 'REQUIREMENTS', status: 'READY' } } } });
    if (!m) throw notFound('Meeting');
    const note = m.notes[0];
    if (!note?.content) throw new DomainError('NO_DRAFT', 'Draft the requirements first.', 409);
    const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: a.workspaceId }, select: { name: true, legalName: true } });
    const r = schemas.RequirementsSchema.parse(note.content);
    const html = renderRequirementsHtml({ logo: await this.branding.dataUrl(a.workspaceId), workspaceName: ws.legalName ?? ws.name, clientName: m.client?.name ?? null, meetingTitle: m.title, meetingDate: m.occurredAt.toISOString().slice(0, 10), r });
    return { filename: `${r.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'requirements'}.pdf`, buffer: await this.pdf.render(html) };
  }

  // ───────── background jobs ─────────

  private background(p: Promise<unknown>) {
    const tracked = p.catch((e: Error) => this.log.error(e.message)).finally(() => this.running.delete(tracked));
    this.running.add(tracked);
  }

  /** For tests: wait until every background job started so far has finished. */
  async settle() { while (this.running.size) await Promise.all([...this.running]); }

  private async transcribe(id: string) {
    const m = await this.prisma.meeting.findUniqueOrThrow({ where: { id } });
    try {
      const t = await transcribe(this.env.elevenLabs!, await this.storage.get(m.audioKey!), m.audioMime ?? 'audio/webm', `meeting.${EXT[m.audioMime ?? ''] ?? 'webm'}`, { speakers: m.speakerCount, splitChannels: m.splitChannels });
      if (!t.text) throw new DomainError('EMPTY_TRANSCRIPT', 'No speech was found in the recording. Check the microphone was picked up.', 422);
      await this.prisma.meeting.update({ where: { id }, data: { status: 'READY', error: null, transcript: t.text, segments: t.segments as unknown as Prisma.InputJsonValue, durationSec: t.durationSec, language: t.language,
        // On a split recording the one voice on your microphone is you; you can still rename it.
        ...(t.micSpeaker && !(m.speakerNames as Record<string, string>)[t.micSpeaker] ? { speakerNames: { ...(m.speakerNames as Record<string, string>), [t.micSpeaker]: 'You' } } : {}) } });
    } catch (e) {
      await this.prisma.meeting.update({ where: { id }, data: { status: 'FAILED', error: e instanceof DomainError ? e.message : 'Transcription failed. Try again.' } }).catch(() => undefined);
      if (!(e instanceof DomainError)) throw e;
    }
  }

  private async draft(id: string, kind: MeetingNoteKind) {
    const m = await this.prisma.meeting.findUniqueOrThrow({ where: { id }, include: { client: { select: { name: true } }, project: { select: { name: true } } } });
    try {
      this.anthropic ??= new Anthropic({ maxRetries: 2, timeout: 10 * 60_000 });
      const names = m.speakerNames as Record<string, string>;
      const segs = m.segments as Segment[] | null;
      const transcript = segs?.length ? segs.map((s) => `[${clock(s.start)}] ${speakerLabel(s.speaker, names)}: ${s.text}`).join('\n') : m.transcript!;
      const r = await draft(this.anthropic, this.env.ai!.model, { kind, title: m.title, occurredAt: m.occurredAt, clientName: m.client?.name ?? null, projectName: m.project?.name ?? null, transcript });
      await this.prisma.meetingNote.update({
        where: { meetingId_kind: { meetingId: id, kind } },
        data: { status: 'READY', error: null, edited: false, content: r.content as unknown as Prisma.InputJsonValue, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens },
      });
    } catch (e) {
      await this.prisma.meetingNote.update({ where: { meetingId_kind: { meetingId: id, kind } }, data: { status: 'FAILED', error: e instanceof DomainError ? e.message : 'Drafting failed. Try again.' } }).catch(() => undefined);
      if (!(e instanceof DomainError)) throw e;
    }
  }

  // ───────── internals ─────────

  private async must(a: AuthContext, id: string) {
    const m = await this.prisma.meeting.findFirst({ where: { id, workspaceId: a.workspaceId } });
    if (!m) throw notFound('Meeting');
    return m;
  }

  /** Links must be in this workspace and agree on the client; a project or lead fills in its client. */
  private async links(a: AuthContext, d: { clientId?: string; projectId?: string; engagementId?: string }) {
    const w = a.workspaceId;
    const project = d.projectId ? await this.prisma.project.findFirst({ where: { id: d.projectId, workspaceId: w }, select: { id: true, clientId: true, engagementId: true } }) : null;
    if (d.projectId && !project) throw notFound('Project');
    const engagement = d.engagementId ? await this.prisma.engagement.findFirst({ where: { id: d.engagementId, workspaceId: w }, select: { id: true, clientId: true } }) : null;
    if (d.engagementId && !engagement) throw notFound('Lead');
    const clientId = d.clientId ?? project?.clientId ?? engagement?.clientId ?? null;
    if (clientId && !(await this.prisma.client.findFirst({ where: { id: clientId, workspaceId: w }, select: { id: true } }))) throw notFound('Client');
    if ((project && project.clientId !== clientId) || (engagement && engagement.clientId !== clientId)) throw new DomainError('CLIENT_MISMATCH', 'The project or lead belongs to a different client.', 422);
    return { clientId, projectId: project?.id ?? null, engagementId: engagement?.id ?? project?.engagementId ?? null };
  }

  private summary(m: ListRow | (Omit<ListRow, 'notes'> & { notes: { kind: MeetingNoteKind; status: string; updatedAt: Date }[] })) {
    const stale = m.status === 'TRANSCRIBING' && Date.now() - m.updatedAt.getTime() > STALE_MS;
    return {
      id: m.id, title: m.title, occurredAt: m.occurredAt, source: m.source, durationSec: m.durationSec, createdAt: m.createdAt,
      status: stale ? 'FAILED' as const : m.status, error: stale ? 'Transcription was interrupted. Try again.' : m.error, hasAudio: !!m.audioKey,
      client: m.client, project: m.project, engagement: m.engagement,
      drafts: m.notes.map((n) => ({ kind: n.kind, status: n.status })),
    };
  }
}
