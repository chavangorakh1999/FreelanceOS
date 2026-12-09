import { DomainError } from '../common/errors';

export interface Segment { speaker: string; start: number; end: number; text: string }
export interface Transcript { text: string; language: string | null; durationSec: number | null; segments: Segment[] }

interface ScribeWord { text: string; start?: number; end?: number; type?: 'word' | 'spacing' | 'audio_event'; speaker_id?: string | null; channel_index?: number | null }
interface ScribeChannel { text?: string; language_code?: string; channel_index?: number; words?: ScribeWord[] }
interface ScribeResponse extends ScribeChannel { transcripts?: ScribeChannel[] }

/** How the recording should be read: how many people spoke (when known), and whether it holds your mic and the call on separate channels. */
export interface TranscribeOptions { speakers?: number | null; splitChannels?: boolean }

/** A pause this long starts a new paragraph even when the same person keeps talking. */
const PARAGRAPH_GAP_SEC = 4;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The form fields to try, best first. ElevenLabs' docs disagree on which options combine (speaker count with
 * diarization; diarization with multichannel), so a request the API refuses as invalid falls back to a simpler one.
 */
export function attempts(model: string, o: TranscribeOptions): Record<string, string>[] {
  const base = { model_id: model, timestamps_granularity: 'word', tag_audio_events: 'false' };
  if (o.splitChannels) {
    // Channel 0 is your microphone, channel 1 the call. Speakers are told apart by channel; diarization on top still
    // separates several people on the call, where the API allows it.
    const multi = { ...base, use_multi_channel: 'true', multichannel_output_style: 'combined' };
    return [{ ...multi, diarize: 'true' }, multi, { ...base, diarize: 'true' }];
  }
  const diarized = { ...base, diarize: 'true' };
  return o.speakers && o.speakers > 0 ? [{ ...diarized, num_speakers: String(Math.min(32, o.speakers)) }, diarized] : [diarized];
}

/**
 * Speech to text with ElevenLabs Scribe: one request with the recording, diarized (who spoke when) with word timings.
 * Words are folded into speaker turns, which is what the transcript view and the AI prompt both read.
 */
export async function transcribe(cfg: { apiKey: string; baseUrl: string; model: string }, audio: Buffer, mime: string, fileName: string, o: TranscribeOptions = {}): Promise<Transcript & { micSpeaker: string | null }> {
  const tries = attempts(cfg.model, o);
  for (let i = 0; ; i++) {
    const form = new FormData();
    for (const [k, v] of Object.entries(tries[i]!)) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), fileName);
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': cfg.apiKey }, body: form, signal: AbortSignal.timeout(20 * 60_000) });
    } catch (e) {
      throw new DomainError('TRANSCRIPTION_UNAVAILABLE', `The transcription service could not be reached (${(e as Error).message}). Try again in a minute.`, 503);
    }
    if (res.ok) return toTranscript((await res.json()) as ScribeResponse);
    const body = await res.text().catch(() => '');
    if ((res.status === 400 || res.status === 422) && i < tries.length - 1) continue; // an option combination it does not take
    const detail = /"message"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? body.slice(0, 200);
    const why = res.status === 401 ? 'the ElevenLabs API key was refused' : res.status === 429 ? 'the ElevenLabs quota or rate limit was reached' : `ElevenLabs answered ${res.status}${detail ? `: ${detail}` : ''}`;
    throw new DomainError('TRANSCRIPTION_FAILED', `Transcription failed: ${why}.`, 502);
  }
}

/**
 * Folds words into speaker turns. Speakers are renumbered speaker_0, speaker_1… in the order they first speak, so
 * labels stay simple whether they came from diarization, channels or both ("channel 1, speaker 0").
 * `micSpeaker` is the one speaker heard on channel 0 (your microphone), when the recording kept the channels apart.
 */
export function toTranscript(r: ScribeResponse): Transcript & { micSpeaker: string | null } {
  // "separate" style multichannel answers (one transcript per channel) are merged into one time-ordered list.
  const words = r.words?.length ? r.words
    : (r.transcripts ?? []).flatMap((t, n) => (t.words ?? []).map((w) => ({ ...w, channel_index: w.channel_index ?? t.channel_index ?? n }))).sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  const ids = new Map<string, string>();
  const channelOf = new Map<string, number>();
  const idFor = (w: ScribeWord) => {
    const raw = `${w.channel_index ?? ''}|${w.speaker_id ?? (w.channel_index == null ? 'speaker_0' : '')}`;
    if (!ids.has(raw)) { ids.set(raw, `speaker_${ids.size}`); if (w.channel_index != null) channelOf.set(`speaker_${ids.size - 1}`, w.channel_index); }
    return ids.get(raw)!;
  };
  const segments: Segment[] = [];
  let cur: Segment | null = null;
  let lastEnd = 0;
  for (const w of words) {
    if (w.type === 'audio_event') continue;
    if (w.type === 'spacing') { if (cur) cur.text += w.text; continue; }
    const speaker = idFor(w);
    const start = w.start ?? lastEnd;
    if (!cur || cur.speaker !== speaker || start - lastEnd > PARAGRAPH_GAP_SEC) {
      if (cur) segments.push(cur);
      cur = { speaker, start: r2(start), end: r2(w.end ?? start), text: '' };
    }
    cur.text += w.text;
    cur.end = r2(w.end ?? start);
    lastEnd = Math.max(lastEnd, w.end ?? start);
  }
  if (cur) segments.push(cur);
  const clean = segments.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() })).filter((s) => s.text);
  const text = (r.words?.length || !r.transcripts?.length ? r.text ?? '' : '').trim() || clean.map((s) => s.text).join('\n');
  const onMic = [...channelOf].filter(([, c]) => c === 0).map(([id]) => id);
  const language = r.language_code ?? r.transcripts?.[0]?.language_code ?? null;
  return { text, language, durationSec: clean.length ? Math.ceil(Math.max(...clean.map((s) => s.end))) : null, segments: clean, micSpeaker: onMic.length === 1 ? onMic[0]! : null };
}

/** "speaker_0" → "Speaker 1", unless the user named them. */
export const speakerLabel = (id: string, names: Record<string, string>) => names[id]?.trim() || `Speaker ${Number(/(\d+)$/.exec(id)?.[1] ?? 0) + 1}`;

export const clock = (sec: number) => { const s = Math.floor(sec); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };
