import { DomainError } from '../common/errors';

export interface Segment { speaker: string; start: number; end: number; text: string }
export interface Transcript { text: string; language: string | null; durationSec: number | null; segments: Segment[] }

interface ScribeWord { text: string; start?: number; end?: number; type?: 'word' | 'spacing' | 'audio_event'; speaker_id?: string | null }
interface ScribeResponse { text?: string; language_code?: string; words?: ScribeWord[] }

/** A pause this long starts a new paragraph even when the same person keeps talking. */
const PARAGRAPH_GAP_SEC = 4;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Speech to text with ElevenLabs Scribe: one request with the recording, diarized (who spoke when) with word timings.
 * Words are folded into speaker turns, which is what the transcript view and the AI prompt both read.
 */
export async function transcribe(cfg: { apiKey: string; baseUrl: string; model: string }, audio: Buffer, mime: string, fileName: string): Promise<Transcript> {
  const form = new FormData();
  form.append('model_id', cfg.model);
  form.append('diarize', 'true');
  form.append('timestamps_granularity', 'word');
  form.append('tag_audio_events', 'false');
  form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), fileName);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': cfg.apiKey }, body: form, signal: AbortSignal.timeout(20 * 60_000) });
  } catch (e) {
    throw new DomainError('TRANSCRIPTION_UNAVAILABLE', `The transcription service could not be reached (${(e as Error).message}). Try again in a minute.`, 503);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const detail = /"message"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? body.slice(0, 200);
    const why = res.status === 401 ? 'the ElevenLabs API key was refused' : res.status === 429 ? 'the ElevenLabs quota or rate limit was reached' : `ElevenLabs answered ${res.status}${detail ? `: ${detail}` : ''}`;
    throw new DomainError('TRANSCRIPTION_FAILED', `Transcription failed: ${why}.`, 502);
  }
  return toTranscript((await res.json()) as ScribeResponse);
}

export function toTranscript(r: ScribeResponse): Transcript {
  const segments: Segment[] = [];
  let cur: Segment | null = null;
  let lastEnd = 0;
  for (const w of r.words ?? []) {
    if (w.type === 'audio_event') continue;
    if (w.type === 'spacing') { if (cur) cur.text += w.text; continue; }
    const speaker = w.speaker_id ?? 'speaker_0';
    const start = w.start ?? lastEnd;
    if (!cur || cur.speaker !== speaker || start - lastEnd > PARAGRAPH_GAP_SEC) {
      if (cur) segments.push(cur);
      cur = { speaker, start: r2(start), end: r2(w.end ?? start), text: '' };
    }
    cur.text += w.text;
    cur.end = r2(w.end ?? start);
    lastEnd = w.end ?? start;
  }
  if (cur) segments.push(cur);
  const clean = segments.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() })).filter((s) => s.text);
  const text = (r.text ?? clean.map((s) => s.text).join('\n')).trim();
  return { text, language: r.language_code ?? null, durationSec: clean.length ? Math.ceil(clean[clean.length - 1]!.end) : null, segments: clean };
}

/** "speaker_0" → "Speaker 1", unless the user named them. */
export const speakerLabel = (id: string, names: Record<string, string>) => names[id]?.trim() || `Speaker ${Number(/(\d+)$/.exec(id)?.[1] ?? 0) + 1}`;

export const clock = (sec: number) => { const s = Math.floor(sec); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };
