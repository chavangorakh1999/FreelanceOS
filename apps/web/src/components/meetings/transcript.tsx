'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileAudio, Pencil, Trash2 } from 'lucide-react';
import { forwardRef, useEffect, useMemo, useState } from 'react';
import { Button, Card, CardHead, Dialog, ErrorNote, Field, Input, Spinner, Textarea } from '@/components/ui';
import { api, fetchFile, MeetingDetail } from '@/lib/api';

export const clock = (sec: number) => { const s = Math.floor(sec); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };
export const speakerLabel = (id: string, names: Record<string, string>) => names[id]?.trim() || `Speaker ${Number(/(\d+)$/.exec(id)?.[1] ?? 0) + 1}`;

/** The recording (when kept), who spoke, and what was said. Clicking a time plays from there. */
export const TranscriptCard = forwardRef<HTMLAudioElement, { m: MeetingDetail; onSeek: (sec: number) => void }>(function TranscriptCard({ m, onSeek }, audioRef) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['meeting', m.id] });
  const [src, setSrc] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<unknown>(null);
  const [naming, setNaming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    if (!m.hasAudio) { setSrc(null); return; }
    let url = ''; let live = true;
    fetchFile(`/meetings/${m.id}/audio`, 'meeting').then(({ blob }) => { if (live) { url = URL.createObjectURL(blob); setSrc(url); } }).catch((e: unknown) => { if (live) setAudioError(e); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [m.id, m.hasAudio]);
  const speakers = useMemo(() => [...new Set((m.segments ?? []).map((s) => s.speaker))], [m.segments]);
  const removeAudio = useMutation({ mutationFn: () => api(`/meetings/${m.id}/audio`, { method: 'DELETE' }), onSuccess: () => { setDeleting(false); refresh(); } });

  return (
    <Card className="py-6" aria-labelledby="tr-h">
      <div className="px-6 pb-3">
        <CardHead id="tr-h" icon={<FileAudio size={18} />} title="Transcript"
          actions={<div className="flex gap-2">
            {speakers.length > 0 && <Button onClick={() => setNaming(true)}><Pencil size={15} aria-hidden="true" />Name speakers</Button>}
            {m.source === 'PASTED' && <Button onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" />Edit</Button>}
          </div>} />
        {m.hasAudio && (
          <div className="mt-3 grid gap-2">
            {src ? <audio ref={audioRef} controls src={src} className="w-full" /> : audioError ? <ErrorNote error={audioError} /> : <Spinner label="Loading the recording" />}
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span>The recording is private to your workspace.</span>
              {m.status !== 'TRANSCRIBING' && <button type="button" className="inline-flex items-center gap-1 text-danger hover:underline" onClick={() => setDeleting(true)}><Trash2 size={13} aria-hidden="true" />Delete recording, keep transcript</button>}
            </div>
          </div>
        )}
      </div>
      <div className="max-h-[560px] overflow-y-auto border-t border-line px-6 pt-4">
        {m.segments?.length ? (
          <ol className="grid gap-3">
            {m.segments.map((s, i) => (
              <li key={i} className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                <button type="button" onClick={() => onSeek(s.start)} disabled={!m.hasAudio} className="mt-0.5 font-mono text-[12px] text-muted tabular-nums enabled:hover:text-accent enabled:hover:underline" aria-label={`Play from ${clock(s.start)}`}>{clock(s.start)}</button>
                <p><span className="font-medium">{speakerLabel(s.speaker, m.speakerNames)}:</span> <span className="text-ink-2">{s.text}</span></p>
              </li>))}
          </ol>
        ) : m.transcript ? <p className="whitespace-pre-wrap text-sm text-ink-2">{m.transcript}</p>
          : <p className="text-sm text-muted">{m.status === 'TRANSCRIBING' ? 'The transcript appears here when it is ready.' : 'No transcript.'}</p>}
      </div>
      {naming && <NameSpeakers m={m} speakers={speakers} onClose={() => setNaming(false)} onDone={() => { setNaming(false); refresh(); }} />}
      {editing && <EditTranscript m={m} onClose={() => setEditing(false)} onDone={() => { setEditing(false); refresh(); }} />}
      <Dialog open={deleting} onClose={() => setDeleting(false)} title="Delete the recording?"
        footer={<><Button onClick={() => setDeleting(false)}>Cancel</Button><Button variant="danger" onClick={() => removeAudio.mutate()} disabled={removeAudio.isPending}>Delete recording</Button></>}>
        <p className="text-ink-2">The audio is removed for good. The transcript and any drafts stay.</p>
        <div className="mt-3"><ErrorNote error={removeAudio.error} /></div>
      </Dialog>
    </Card>
  );
});

function NameSpeakers({ m, speakers, onClose, onDone }: { m: MeetingDetail; speakers: string[]; onClose: () => void; onDone: () => void }) {
  const [names, setNames] = useState<Record<string, string>>(() => ({ ...m.speakerNames }));
  const save = useMutation({ mutationFn: () => api(`/meetings/${m.id}`, { method: 'PATCH', body: { speakerNames: names } }), onSuccess: onDone });
  const sample = (sp: string) => m.segments?.find((s) => s.speaker === sp && s.text.length > 20)?.text ?? m.segments?.find((s) => s.speaker === sp)?.text ?? '';
  return (
    <Dialog open onClose={onClose} title="Name the speakers" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>Save names</Button></>}>
      <p className="mb-4 text-ink-2">Names make the transcript easier to read and help the AI tell your client’s asks from your own.</p>
      <div className="grid gap-4">
        {speakers.map((sp) => (
          <Field key={sp} label={`Speaker ${Number(/(\d+)$/.exec(sp)?.[1] ?? 0) + 1}`} hint={`“${sample(sp).slice(0, 90)}${sample(sp).length > 90 ? '…' : ''}”`}>
            {(id, d) => <Input id={id} aria-describedby={d} value={names[sp] ?? ''} maxLength={60} placeholder="e.g. Priya (client)" onChange={(e) => setNames((n) => ({ ...n, [sp]: e.target.value }))} />}
          </Field>))}
      </div>
      <div className="mt-3"><ErrorNote error={save.error} /></div>
    </Dialog>
  );
}

function EditTranscript({ m, onClose, onDone }: { m: MeetingDetail; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState(m.transcript ?? '');
  const save = useMutation({ mutationFn: () => api(`/meetings/${m.id}`, { method: 'PATCH', body: { transcript: text } }), onSuccess: onDone });
  return (
    <Dialog open onClose={onClose} wide title="Edit transcript" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending || text.trim().length < 20}>Save</Button></>}>
      <Field label="Transcript" hint="Drafts already made are not changed. Draft them again to use the edited text.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={16} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <div className="mt-3"><ErrorNote error={save.error} /></div>
    </Dialog>
  );
}
