'use client';

import { Mic, MonitorSpeaker, Pause, Play, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';

/** `splitChannels`: your microphone is the left channel and the call's tab audio the right, so the two are never confused. */
export interface Recording { blob: Blob; mime: string; seconds: number; splitChannels: boolean }

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const pickType = () => (typeof MediaRecorder === 'undefined' ? null : TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '');
const clock = (s: number) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Records a meeting in the browser: your microphone, plus (optionally) the other side of a call running in a browser
 * tab, mixed into one track. Nothing leaves the browser until recording stops and the parent uploads it.
 */
export function Recorder({ onDone, onActive, disabled }: { onDone: (r: Recording) => void; onActive?: (active: boolean) => void; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [consent, setConsent] = useState(false);
  const [withTab, setWithTab] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef<{ rec: MediaRecorder; ctx: AudioContext; streams: MediaStream[]; chunks: Blob[]; timer: number; raf: number; startedAt: number; pausedFor: number; pausedAt: number | null } | null>(null);
  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && pickType() !== null;
  const canShareTab = typeof window !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

  const cleanup = () => {
    const l = live.current;
    if (!l) return;
    clearInterval(l.timer); cancelAnimationFrame(l.raf);
    l.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    void l.ctx.close().catch(() => undefined);
    live.current = null;
  };
  useEffect(() => cleanup, []);
  useEffect(() => { onActive?.(state !== 'idle'); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state === 'idle') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state]);

  const start = async () => {
    setError(null); setNote(null);
    const streams: MediaStream[] = [];
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streams.push(mic);
      if (withTab) {
        try {
          const tab = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
          tab.getVideoTracks().forEach((t) => t.stop()); // only the call audio is kept
          if (tab.getAudioTracks().length) streams.push(tab);
          else setNote('No tab audio was shared, so only your microphone is recorded. Next time, pick the call’s tab and tick “Share tab audio”.');
        } catch { setNote('Tab sharing was cancelled, so only your microphone is recorded.'); }
      }
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      const split = streams.length > 1;
      if (split) {
        // Your mic on channel 0, the call on channel 1, each folded to mono first: the transcription then knows which
        // voice is yours without guessing.
        const merger = ctx.createChannelMerger(2);
        streams.forEach((s, n) => {
          const mono = ctx.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers';
          const src = ctx.createMediaStreamSource(s); src.connect(mono); src.connect(analyser); mono.connect(merger, 0, n);
        });
        dest.channelCount = 2; merger.connect(dest);
      } else for (const s of streams) { const src = ctx.createMediaStreamSource(s); src.connect(dest); src.connect(analyser); }
      const type = pickType()!;
      const rec = new MediaRecorder(dest.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: split ? 64_000 : 48_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const l = live.current;
        const secs = l ? Math.round((Date.now() - l.startedAt - l.pausedFor - (l.pausedAt ? Date.now() - l.pausedAt : 0)) / 1000) : seconds;
        const mime = rec.mimeType || type || 'audio/webm';
        cleanup(); setState('idle'); setLevel(0);
        onDone({ blob: new Blob(chunks, { type: mime }), mime, seconds: secs, splitChannels: split });
      };
      rec.start(1000);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => { analyser.getByteTimeDomainData(buf); let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128)); setLevel(Math.min(1, peak / 64)); if (live.current) live.current.raf = requestAnimationFrame(tick); };
      live.current = { rec, ctx, streams, chunks, startedAt: Date.now(), pausedFor: 0, pausedAt: null, raf: requestAnimationFrame(tick), timer: 0 };
      live.current.timer = window.setInterval(() => { const l = live.current; if (l) setSeconds(Math.round((Date.now() - l.startedAt - l.pausedFor - (l.pausedAt ? Date.now() - l.pausedAt : 0)) / 1000)); }, 500);
      setSeconds(0); setState('recording');
    } catch (e) {
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      setError((e as Error).name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser’s address bar, then try again.' : `The microphone could not be started (${(e as Error).message}).`);
    }
  };
  const pause = () => { const l = live.current; if (!l) return; l.rec.pause(); l.pausedAt = Date.now(); setState('paused'); };
  const resume = () => { const l = live.current; if (!l) return; l.rec.resume(); if (l.pausedAt) l.pausedFor += Date.now() - l.pausedAt; l.pausedAt = null; setState('recording'); };
  const stop = () => live.current?.rec.stop();

  if (!supported) return <p className="rounded-[14px] bg-sunken px-3.5 py-3 text-sm text-ink-2">This browser can’t record audio. Use Chrome, Edge, Firefox or Safari, or upload a recording instead.</p>;

  return (
    <div className="grid gap-3">
      {state === 'idle' ? (
        <>
          {canShareTab && (
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" checked={withTab} onChange={(e) => setWithTab(e.target.checked)} className="mt-0.5 size-4 accent-[var(--ink)]" />
              <span><span className="font-medium">Also record the call from a browser tab</span><span className="block text-muted">For Google Meet, Zoom or Teams in the browser: pick the call’s tab and tick “Share tab audio”. Your voice and the call are kept on separate channels, so the transcript never confuses you with the client. Without it, only your side is heard clearly.</span></span>
            </label>
          )}
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--ink)]" />
            <span>Everyone in the meeting knows it is being recorded and agrees.</span>
          </label>
          <div><Button variant="primary" onClick={() => void start()} disabled={!consent || disabled}><Mic size={16} aria-hidden="true" />Start recording</Button></div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-sunken px-4 py-3" role="group" aria-label="Recording">
          <span className={`size-2.5 rounded-full ${state === 'recording' ? 'animate-pulse bg-danger' : 'bg-muted'}`} aria-hidden="true" />
          <span className="font-medium tabular-nums" aria-live="off">{clock(seconds)}</span>
          <span className="text-sm text-muted">{state === 'paused' ? 'Paused' : 'Recording'}{live.current && live.current.streams.length > 1 && <> · <MonitorSpeaker size={14} className="inline" aria-hidden="true" /> with call audio</>}</span>
          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-card" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
            <span className="block h-full bg-[var(--ink)] transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
          </span>
          <span className="ml-auto flex gap-2">
            {state === 'recording' ? <Button onClick={pause}><Pause size={16} aria-hidden="true" />Pause</Button> : <Button onClick={resume}><Play size={16} aria-hidden="true" />Resume</Button>}
            <Button variant="primary" onClick={stop}><Square size={14} aria-hidden="true" />Stop and save</Button>
          </span>
        </div>
      )}
      {note && <p className="rounded-[14px] bg-amber-50 px-3.5 py-2.5 text-sm text-amber-ink" role="status">{note}</p>}
      {error && <p className="rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
