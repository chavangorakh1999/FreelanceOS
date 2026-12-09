import { breakdownToEstimateLines, calculateEstimate, MeetingBreakdown, MeetingRequirements } from '@freelanceos/shared';
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { MeetingsService } from '../src/meetings/meetings.service';
import { attempts, toTranscript } from '../src/meetings/transcription';
import { delivery } from './delivery-helpers';
import { fakeAi, FakeAi } from './fake-ai';
import { bearer, createHarness, Harness, seedOtherWorkspace, setupOwner } from './harness';

const REQUIREMENTS: MeetingRequirements = {
  title: 'Online store for Northwind: requirements', summary: 'Northwind sells tea online and wants its own store.',
  goals: ['Sell directly instead of through marketplaces'], people: [{ name: 'Priya', role: 'Client, founder' }],
  requirements: [
    { area: 'Checkout', text: 'Customers pay by UPI and card.', priority: 'must', quote: 'we need UPI and cards', at: 12 },
    { area: 'Catalogue', text: 'Products can be filtered by flavour.', priority: 'should', quote: 'filter by flavour', at: 40 },
  ],
  nonFunctional: [{ text: 'Works well on phones.', quote: 'most buyers are on mobile', at: 55 }],
  outOfScope: ['A mobile app'], decisions: ['Launch before Diwali'], openQuestions: ['Who writes product descriptions?'],
  actionItems: [{ task: 'Send product photos', owner: 'Priya', due: 'Friday' }], risks: ['Tight deadline'], budget: 'Around 2 lakh', timeline: 'Six weeks',
};
const BREAKDOWN: MeetingBreakdown = {
  summary: 'A tea store with UPI checkout.', pricingSuggestion: 'MILESTONE', pricingReason: 'Clear scope in phases.', mobile: 'cross',
  items: [
    { catalogId: 'store', name: 'Online store', group: 'E-commerce', qty: 1, hoursEach: null, why: 'They want to sell tea.', quote: 'sell our teas' },
    { catalogId: 'payments', name: 'UPI and card payments', group: 'Accounts and payments', qty: 1, hoursEach: null, why: 'Checkout.', quote: 'UPI and cards' },
    { catalogId: null, name: 'Gift box builder', group: 'E-commerce', qty: 1, hoursEach: 14, why: 'Custom boxes.', quote: 'build your own gift box' },
  ],
  assumptions: ['Client supplies photos'], exclusions: ['Mobile app'], questions: ['How many products?'],
};
const SCRIBE = {
  language_code: 'en', text: 'Hi Priya. We need UPI and cards. Sure.',
  words: [
    { text: 'Hi', start: 0.1, end: 0.3, type: 'word', speaker_id: 'speaker_0' }, { text: ' ', type: 'spacing', speaker_id: 'speaker_0' },
    { text: 'Priya.', start: 0.3, end: 0.8, type: 'word', speaker_id: 'speaker_0' },
    { text: '(laughs)', start: 0.8, end: 1, type: 'audio_event', speaker_id: 'speaker_1' },
    { text: 'We', start: 1.2, end: 1.4, type: 'word', speaker_id: 'speaker_1' }, { text: ' ', type: 'spacing', speaker_id: 'speaker_1' },
    { text: 'need', start: 1.4, end: 1.6, type: 'word', speaker_id: 'speaker_1' }, { text: ' ', type: 'spacing', speaker_id: 'speaker_1' },
    { text: 'UPI', start: 1.6, end: 2, type: 'word', speaker_id: 'speaker_1' }, { text: ' ', type: 'spacing', speaker_id: 'speaker_1' },
    { text: 'and', start: 2, end: 2.2, type: 'word', speaker_id: 'speaker_1' }, { text: ' ', type: 'spacing', speaker_id: 'speaker_1' },
    { text: 'cards.', start: 2.2, end: 2.6, type: 'word', speaker_id: 'speaker_1' },
    { text: 'Sure.', start: 72.5, end: 73, type: 'word', speaker_id: 'speaker_0' },
  ],
};
// The start of a real WebM file (EBML header), then filler.
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]), Buffer.alloc(2000, 7)]);
const PASTED = 'Priya: We sell tea and want our own online store, with UPI and cards at checkout.\nMe: Got it, and a gift box builder?';
const KEYS = ['ELEVENLABS_API_KEY', 'ELEVENLABS_API_BASE', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL'] as const;

describe('meetings: transcripts become AI drafts', () => {
  let h: Harness;
  let token: string;
  let ai: FakeAi;
  let svc: MeetingsService;
  const saved: Partial<Record<(typeof KEYS)[number], string>> = {};
  beforeAll(async () => {
    ai = await fakeAi();
    for (const k of KEYS) saved[k] = process.env[k];
    Object.assign(process.env, { ELEVENLABS_API_KEY: 'xi-test', ELEVENLABS_API_BASE: ai.url, ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: ai.url });
    h = await createHarness();
    svc = h.app.get(MeetingsService);
  });
  afterAll(async () => {
    await h.close(); await ai.close();
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  beforeEach(async () => {
    await h.reset(); ({ token } = await setupOwner(h));
    ai.seen.length = 0; ai.stt = { status: 200, body: SCRIBE }; ai.claude = { requirements: REQUIREMENTS, breakdown: BREAKDOWN };
  });
  const http = () => h.http();
  const paste = (fields: Record<string, string> = {}) => {
    const r = http().post('/meetings').set(bearer(token)).field('title', 'Discovery call').field('transcript', PASTED);
    for (const [k, v] of Object.entries(fields)) r.field(k, v);
    return r;
  };
  const get = async (id: string) => (await http().get(`/meetings/${id}`).set(bearer(token)).expect(200)).body;

  it('says what is set up', async () => {
    expect((await http().get('/meetings/capabilities').set(bearer(token)).expect(200)).body).toEqual({ transcription: true, ai: true, maxUploadMb: 200 });
    expect(loadEnv({ DATABASE_URL: 'x', JWT_ACCESS_SECRET: 'x'.repeat(32) }).elevenLabs).toBeUndefined();
    expect(loadEnv({ DATABASE_URL: 'x', JWT_ACCESS_SECRET: 'x'.repeat(32) }).ai).toBeUndefined();
    expect(loadEnv({ DATABASE_URL: 'x', JWT_ACCESS_SECRET: 'x'.repeat(32), ELEVENLABS_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' })).toMatchObject({ elevenLabs: { model: 'scribe_v3', baseUrl: 'https://api.elevenlabs.io' }, ai: { model: 'claude-opus-5-5' } });
  });

  it('a pasted transcript is ready at once, and drafts requirements with Claude using a JSON schema', async () => {
    const m = (await paste().expect(201)).body;
    expect(m).toMatchObject({ source: 'PASTED', status: 'READY', transcript: PASTED, segments: null, hasAudio: false });
    const after = (await http().post(`/meetings/${m.id}/drafts/REQUIREMENTS`).set(bearer(token)).expect(200)).body;
    expect(after.notes).toEqual([expect.objectContaining({ kind: 'REQUIREMENTS', status: 'GENERATING' })]);
    await svc.settle();
    const done = await get(m.id);
    expect(done.notes[0]).toMatchObject({ kind: 'REQUIREMENTS', status: 'READY', content: REQUIREMENTS, edited: false, model: 'claude-opus-5-5' });
    expect(done.drafts).toEqual([{ kind: 'REQUIREMENTS', status: 'READY' }]);

    const call = ai.seen.find((s) => s.path.startsWith('/v1/messages'))!;
    const body = JSON.parse(call.body.toString());
    expect(call.headers.authorization).toBe('Bearer sk-ant-test');
    expect(String(call.headers['anthropic-beta'])).toContain('server-side-fallback-2026-07-01');
    expect(body).toMatchObject({ model: 'claude-opus-5-5', max_tokens: 16000, fallbacks: 'default', output_config: { effort: 'high', format: { type: 'json_schema' } } });
    expect(body.messages[0].content[0].cache_control).toEqual({ type: 'ephemeral' }); // caches instructions + transcript, for redrafts
    expect(body.output_config.format.schema.additionalProperties).toBe(false);
    expect(body.messages[0].content[0].text).toContain('<transcript>\nPriya: We sell tea');
    expect(body.thinking).toBeUndefined(); // Opus 5.5 always thinks; effort is the control

    // The requirements become a PDF the freelancer can preview and send.
    if (existsSync(process.env.CHROMIUM_PATH ?? '/nonexistent')) {
      const pdf = await http().get(`/meetings/${m.id}/requirements.pdf`).set(bearer(token)).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');
    }
  });

  it('a recording is transcribed with speakers, renamed speakers reach the prompt, and the recording can be deleted', async () => {
    const m = (await http().post('/meetings').set(bearer(token)).field('title', 'Kickoff').field('recorded', 'true').attach('file', WEBM, { filename: 'call.webm', contentType: 'audio/webm' }).expect(201)).body;
    expect(m).toMatchObject({ source: 'RECORDED', status: 'TRANSCRIBING', hasAudio: true });
    await svc.settle();
    const done = await get(m.id);
    expect(done).toMatchObject({ status: 'READY', language: 'en', durationSec: 73, transcript: SCRIBE.text });
    // Words become speaker turns; audio events are dropped; a long pause starts a new turn.
    expect(done.segments).toEqual([
      { speaker: 'speaker_0', start: 0.1, end: 0.8, text: 'Hi Priya.' },
      { speaker: 'speaker_1', start: 1.2, end: 2.6, text: 'We need UPI and cards.' },
      { speaker: 'speaker_0', start: 72.5, end: 73, text: 'Sure.' },
    ]);
    const stt = ai.seen.find((s) => s.path === '/v1/speech-to-text')!;
    expect(stt.headers['xi-api-key']).toBe('xi-test');
    const form = stt.body.toString('latin1');
    for (const f of ['model_id"\r\n\r\nscribe_v3', 'diarize"\r\n\r\ntrue', 'timestamps_granularity"\r\n\r\nword']) expect(form).toContain(f);

    // The recording plays back byte for byte.
    const audio = await http().get(`/meetings/${m.id}/audio`).set(bearer(token)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(audio.headers['content-type']).toBe('audio/webm');
    expect(Buffer.compare(audio.body as Buffer, WEBM)).toBe(0);

    await http().patch(`/meetings/${m.id}`).set(bearer(token)).send({ speakerNames: { speaker_1: 'Priya', 'bad key': 'x' } }).expect(200);
    await http().post(`/meetings/${m.id}/drafts/PROPOSAL_BREAKDOWN`).set(bearer(token)).expect(200);
    await svc.settle();
    const prompt = JSON.parse(ai.seen.find((s) => s.path.startsWith('/v1/messages'))!.body.toString()).messages[0].content[0].text as string;
    expect(prompt).toContain('[0:01] Priya: We need UPI and cards.');
    expect(prompt).toContain('[1:12] Speaker 1: Sure.');
    expect((await get(m.id)).speakerNames).toEqual({ speaker_1: 'Priya' });

    // Deleting the recording keeps the transcript and drafts.
    const row = await h.prisma.meeting.findUniqueOrThrow({ where: { id: m.id } });
    expect(existsSync(`/tmp/fos-test-storage/${row.audioKey}`)).toBe(true);
    const kept = (await http().delete(`/meetings/${m.id}/audio`).set(bearer(token)).expect(200)).body;
    expect(kept).toMatchObject({ hasAudio: false, audio: null, transcript: SCRIBE.text });
    expect(existsSync(`/tmp/fos-test-storage/${row.audioKey}`)).toBe(false);
    await http().get(`/meetings/${m.id}/audio`).set(bearer(token)).expect(404);
  });

  it('a recording with your mic and the call on separate channels: speakers per channel, and you are named', async () => {
    // A combined multichannel answer: channel 0 is the mic (you), channel 1 the call with two people on it.
    const w = (text: string, start: number, ch: number, sp: string) => ({ text, start, end: start + 0.4, type: 'word', speaker_id: sp, channel_index: ch });
    ai.stt = { status: 200, body: { language_code: 'en', text: '', words: [w('Hello', 0, 0, 'speaker_0'), w('Hi', 1, 1, 'speaker_0'), w('Morning', 2, 1, 'speaker_1'), w('Great', 3, 0, 'speaker_0')] },
      refuse: /name="use_multi_channel"[\s\S]*name="diarize"/ }; // pretend diarize and multichannel do not combine
    const m = (await http().post('/meetings').set(bearer(token)).field('title', 'Call').field('recorded', 'true').field('splitChannels', 'true').field('speakers', '3')
      .attach('file', WEBM, { filename: 'call.webm', contentType: 'audio/webm' }).expect(201)).body;
    await svc.settle();
    const done = await get(m.id);
    expect(done.status).toBe('READY');
    expect(done.segments.map((x: { speaker: string; text: string }) => `${x.speaker}:${x.text}`)).toEqual(['speaker_0:Hello', 'speaker_1:Hi', 'speaker_2:Morning', 'speaker_0:Great']);
    expect(done.speakerNames).toEqual({ speaker_0: 'You' });
    const forms = ai.seen.filter((x) => x.path === '/v1/speech-to-text').map((x) => x.body.toString('latin1'));
    expect(forms).toHaveLength(2); // refused once, then multichannel without diarization
    expect(forms[1]).toContain('use_multi_channel"\r\n\r\ntrue');
    expect(forms[1]).toContain('multichannel_output_style"\r\n\r\ncombined');
    expect(forms[1]).not.toContain('name="diarize"');
    for (const f of forms) expect(f).not.toContain('num_speakers'); // the channels decide the speakers
  });

  it('passes how many people spoke, and drops it if the API will not take it', async () => {
    ai.stt = { status: 200, body: SCRIBE, refuse: /name="num_speakers"/ };
    const m = (await http().post('/meetings').set(bearer(token)).field('title', 'Workshop').field('speakers', '4').attach('file', WEBM, { filename: 'call.webm', contentType: 'audio/webm' }).expect(201)).body;
    await svc.settle();
    expect((await get(m.id)).status).toBe('READY');
    const forms = ai.seen.filter((x) => x.path === '/v1/speech-to-text').map((x) => x.body.toString('latin1'));
    expect(forms[0]).toContain('num_speakers"\r\n\r\n4');
    expect(forms[0]).toContain('diarize"\r\n\r\ntrue');
    expect(forms[1]).not.toContain('num_speakers');
    await http().post('/meetings').set(bearer(token)).field('title', 'x').field('speakers', '40').attach('file', WEBM, { filename: 'c.webm', contentType: 'audio/webm' }).expect(400);
  });

  it('reads both multichannel answer styles and plain diarization the same way', () => {
    expect(attempts('scribe_v3', {})).toEqual([{ model_id: 'scribe_v3', timestamps_granularity: 'word', tag_audio_events: 'false', diarize: 'true' }]);
    expect(attempts('m', { speakers: 50 })[0]!.num_speakers).toBe('32');
    expect(attempts('m', { splitChannels: true, speakers: 3 }).map((a) => a.num_speakers)).toEqual([undefined, undefined, undefined]);
    // "separate" style: one transcript per channel, merged by time.
    const sep = toTranscript({ transcripts: [
      { channel_index: 0, language_code: 'en', words: [{ text: 'Hello', start: 0, end: 1, type: 'word' }, { text: 'Bye', start: 9, end: 10, type: 'word' }] },
      { channel_index: 1, words: [{ text: 'Hi', start: 2, end: 3, type: 'word' }] },
    ] });
    expect(sep.segments.map((x) => `${x.speaker}:${x.text}`)).toEqual(['speaker_0:Hello', 'speaker_1:Hi', 'speaker_0:Bye']);
    expect(sep).toMatchObject({ micSpeaker: 'speaker_0', language: 'en', durationSec: 10, text: 'Hello\nHi\nBye' });
    // Two voices on the mic channel (an in-room meeting): nobody is assumed to be you.
    expect(toTranscript({ words: [{ text: 'a', start: 0, end: 1, channel_index: 0, speaker_id: 'speaker_0' }, { text: 'b', start: 2, end: 3, channel_index: 0, speaker_id: 'speaker_1' }] }).micSpeaker).toBeNull();
    // Plain diarization keeps working, and renumbers by first appearance.
    expect(toTranscript({ words: [{ text: 'x', start: 0, end: 1, speaker_id: 'speaker_3' }, { text: 'y', start: 2, end: 3, speaker_id: 'speaker_1' }] }).segments.map((x) => x.speaker)).toEqual(['speaker_0', 'speaker_1']);
  });

  it('refuses files that are not audio, reports a failed transcription and retries it', async () => {
    const bad = await http().post('/meetings').set(bearer(token)).field('title', 'x').attach('file', Buffer.from('%PDF-1.7 not audio at all'), { filename: 'call.webm' }).expect(415);
    expect(bad.body.error.code).toBe('NOT_AUDIO');
    expect((await http().post('/meetings').set(bearer(token)).field('title', 'x').expect(422)).body.error.code).toBe('TRANSCRIPT_REQUIRED');

    ai.stt = { status: 401, body: { detail: { status: 'invalid_api_key', message: 'Invalid API key' } } };
    const m = (await http().post('/meetings').set(bearer(token)).field('title', 'Call').attach('file', WEBM, { filename: 'call.webm' }).expect(201)).body;
    await svc.settle();
    expect(await get(m.id)).toMatchObject({ status: 'FAILED', error: 'Transcription failed: the ElevenLabs API key was refused.' });
    ai.stt = { status: 200, body: SCRIBE };
    expect((await http().post(`/meetings/${m.id}/retry`).set(bearer(token)).expect(200)).body.status).toBe('TRANSCRIBING');
    await svc.settle();
    expect((await get(m.id)).status).toBe('READY');
    expect((await http().post(`/meetings/${m.id}/retry`).set(bearer(token)).expect(409)).body.error.code).toBe('NOTHING_TO_RETRY');
  });

  it('a refused or broken AI answer leaves a failed draft that can be drafted again', async () => {
    const m = (await paste().expect(201)).body;
    ai.claude.stopReason = 'refusal';
    await http().post(`/meetings/${m.id}/drafts/REQUIREMENTS`).set(bearer(token)).expect(200);
    await svc.settle();
    expect((await get(m.id)).notes[0]).toMatchObject({ status: 'FAILED', error: 'The AI declined to draft from this transcript.' });
    ai.claude = { requirements: { title: 'only a title' }, breakdown: BREAKDOWN };
    await http().post(`/meetings/${m.id}/drafts/REQUIREMENTS`).set(bearer(token)).expect(200);
    await svc.settle();
    expect((await get(m.id)).notes[0]).toMatchObject({ status: 'FAILED', error: 'The AI answer was incomplete. Try again.' });
    ai.claude = { requirements: REQUIREMENTS, breakdown: BREAKDOWN, status: 401 };
    await http().post(`/meetings/${m.id}/drafts/REQUIREMENTS`).set(bearer(token)).expect(200);
    await svc.settle();
    expect((await get(m.id)).notes[0]).toMatchObject({ status: 'FAILED', error: 'The Anthropic API key was refused. Check ANTHROPIC_API_KEY.' });
  });

  it('saves edits to a draft only in the drafted shape', async () => {
    const m = (await paste().expect(201)).body;
    await http().put(`/meetings/${m.id}/drafts/PROPOSAL_BREAKDOWN`).set(bearer(token)).send({ content: BREAKDOWN }).expect(409);
    await http().post(`/meetings/${m.id}/drafts/PROPOSAL_BREAKDOWN`).set(bearer(token)).expect(200);
    await svc.settle();
    const edited = { ...BREAKDOWN, items: BREAKDOWN.items.slice(0, 2) };
    const saved = (await http().put(`/meetings/${m.id}/drafts/PROPOSAL_BREAKDOWN`).set(bearer(token)).send({ content: edited }).expect(200)).body;
    expect(saved.notes[0]).toMatchObject({ content: edited, edited: true });
    const wrong = await http().put(`/meetings/${m.id}/drafts/PROPOSAL_BREAKDOWN`).set(bearer(token)).send({ content: { ...edited, items: [{ name: 'x' }] } }).expect(400);
    expect(wrong.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('turns a breakdown into pricing-calculator lines: catalogue items keep researched hours, custom work keeps its phase', () => {
    const lines = breakdownToEstimateLines({ items: [...BREAKDOWN.items, { ...BREAKDOWN.items[0]!, catalogId: 'no-such-item', name: 'Renamed item', hoursEach: null }] });
    expect(lines).toEqual([
      { itemId: 'store', qty: 1 }, { itemId: 'payments', qty: 1 },
      { name: 'Gift box builder', qty: 1, hoursEach: 14, group: 'E-commerce' },
      { name: 'Renamed item', qty: 1, hoursEach: 0, group: 'E-commerce' },
    ]);
    const r = calculateEstimate({ currency: 'INR', rate: '1500', basis: 'expected', mobile: 'cross', lines, qaBps: 0, pmBps: 0, contingencyBps: 0, discount: { kind: 'none' }, taxBps: 0 });
    expect(r.lines[2]).toMatchObject({ name: 'Gift box builder', group: 'E-commerce', hours: 14, researched: false });
  });

  it('links meetings to a project and its client, and keeps them inside the workspace', async () => {
    const d = delivery(h, token);
    const clientId = await d.makeClient();
    const project = await d.makeProject(clientId);
    const m = (await paste({ projectId: project.id }).expect(201)).body;
    expect(m.client.id).toBe(clientId);
    expect(m.project.id).toBe(project.id);
    expect((await http().get('/meetings').query({ projectId: project.id }).set(bearer(token)).expect(200)).body.map((x: { id: string }) => x.id)).toEqual([m.id]);
    const other = await d.makeClient('Contoso');
    expect((await paste({ projectId: project.id, clientId: other }).expect(422)).body.error.code).toBe('CLIENT_MISMATCH');

    const o = await seedOtherWorkspace(h);
    await h.http().get(`/meetings/${m.id}`).set(bearer(o.token)).expect(404);
    await h.http().post(`/meetings/${m.id}/drafts/REQUIREMENTS`).set(bearer(o.token)).expect(404);
    await h.http().delete(`/meetings/${m.id}`).set(bearer(o.token)).expect(404);
    expect((await h.http().get('/meetings').set(bearer(o.token)).expect(200)).body).toEqual([]);
    expect((await h.http().post('/meetings').set(bearer(o.token)).field('title', 'x').field('transcript', PASTED).field('clientId', clientId).expect(404)).body.error.code).toBe('NOT_FOUND');

    await http().delete(`/meetings/${m.id}`).set(bearer(token)).expect(204);
    await http().get(`/meetings/${m.id}`).set(bearer(token)).expect(404);
  });
});
