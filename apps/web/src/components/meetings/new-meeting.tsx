'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Dialog, ErrorNote, Field, Input, PillTabs, ProgressBar, Select, Textarea } from '@/components/ui';
import { api, ApiError, Client, MeetingCapabilities, MeetingDetail, Paged, ProjectSummary, saveBlob, uploadWithProgress } from '@/lib/api';
import { Recorder, Recording } from './recorder';

type Mode = 'record' | 'upload' | 'paste';
const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

/** Start a meeting: record it now, upload a recording, or paste the transcript the call tool made. */
export function NewMeetingDialog({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: { clientId?: string; projectId?: string; engagementId?: string } }) {
  const router = useRouter();
  const qc = useQueryClient();
  const caps = useQuery({ queryKey: ['meetings', 'capabilities'], queryFn: () => api<MeetingCapabilities>('/meetings/capabilities'), enabled: open, staleTime: 5 * 60_000 });
  const clients = useQuery({ queryKey: ['clients', 'picker'], queryFn: () => api<Paged<Client>>('/clients', { query: { pageSize: 100, status: 'ACTIVE' } }), enabled: open });
  const [mode, setMode] = useState<Mode>('record');
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(localNow);
  const [clientId, setClientId] = useState(preset?.clientId ?? '');
  const [projectId, setProjectId] = useState(preset?.projectId ?? '');
  const projects = useQuery({ queryKey: ['projects', 'for-client', clientId], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { clientId, pageSize: 100 } }), enabled: open && !!clientId });
  const [file, setFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState('');
  const [speakers, setSpeakers] = useState('');
  const [recording, setRecording] = useState<Recording | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [live, setLive] = useState(false);
  const transcribes = caps.data?.transcription ?? true;
  useEffect(() => { if (caps.data && !caps.data.transcription) setMode('paste'); }, [caps.data]);
  useEffect(() => { if (open) { setWhen(localNow()); setError(null); setProgress(null); } }, [open]);

  const busy = progress !== null || live;
  const send = async (rec?: Recording) => {
    setError(null);
    const form = new FormData();
    form.append('title', title.trim() || (rec ? `Meeting ${new Date().toLocaleDateString()}` : 'Meeting'));
    form.append('occurredAt', new Date(when).toISOString());
    if (clientId) form.append('clientId', clientId);
    if (projectId) form.append('projectId', projectId);
    if (preset?.engagementId) form.append('engagementId', preset.engagementId);
    if (speakers && mode !== 'paste') form.append('speakers', speakers);
    if (rec?.splitChannels) form.append('splitChannels', 'true');
    if (rec) { form.append('recorded', 'true'); form.append('file', rec.blob, `meeting.${rec.mime.includes('mp4') ? 'm4a' : rec.mime.includes('ogg') ? 'ogg' : 'webm'}`); }
    else if (mode === 'upload' && file) form.append('file', file, file.name);
    else form.append('transcript', transcript);
    setProgress(0);
    try {
      const m = await uploadWithProgress<MeetingDetail>('/meetings', form, setProgress);
      void qc.invalidateQueries({ queryKey: ['meetings'] });
      setRecording(null); setFile(null); setTranscript(''); setTitle(''); setSpeakers('');
      onClose();
      router.push(`/meetings/${m.id}`);
    } catch (e) { setError(e); } finally { setProgress(null); }
  };
  const tooBig = !!(file && caps.data && file.size > caps.data.maxUploadMb * 1024 * 1024);
  const canSave = !busy && (mode === 'paste' ? transcript.trim().length >= 20 : mode === 'upload' ? !!file && !tooBig : false);

  return (
    <Dialog open={open} onClose={onClose} locked={busy} wide title="New meeting"
      footer={mode === 'record' && !recording ? <Button onClick={onClose} disabled={busy}>Cancel</Button>
        : <><Button onClick={onClose} disabled={busy}>Cancel</Button>
          {recording ? <Button variant="primary" onClick={() => void send(recording)} disabled={busy}>{progress !== null ? 'Uploading…' : 'Try the upload again'}</Button>
            : <Button variant="primary" onClick={() => void send()} disabled={!canSave}>{progress !== null ? 'Saving…' : mode === 'paste' ? 'Save transcript' : 'Upload and transcribe'}</Button>}</>}>
      <div className="grid gap-4">
        <PillTabs label="How to add the meeting" value={mode} onChange={(m) => { if (!busy && !recording) setMode(m); }}
          tabs={[{ key: 'record', label: 'Record now' }, { key: 'upload', label: 'Upload recording' }, { key: 'paste', label: 'Paste transcript' }]} />
        {!transcribes && mode !== 'paste' && <p className="rounded-[14px] bg-amber-50 px-3.5 py-2.5 text-sm text-amber-ink">Transcription isn’t set up on this server yet (it needs an ElevenLabs API key). Paste the transcript from Zoom, Meet or Teams instead.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Discovery call with Northwind" maxLength={200} />}</Field>
          <Field label="When">{(id) => <Input id={id} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
          <Field label="Client (optional)">{(id) => <Select id={id} value={clientId} onChange={(e) => { setClientId(e.target.value); setProjectId(''); }} disabled={!!preset?.projectId}>
            <option value="">No client yet</option>{clients.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Field label="Project (optional)">{(id) => <Select id={id} value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!clientId || !!preset?.projectId}>
            <option value="">{clientId ? 'Not for a project yet' : 'Pick a client first'}</option>{projects.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>
          {mode !== 'paste' && <Field label="How many people spoke? (optional)" hint="Counting yourself. Knowing this helps tell voices apart.">{(id, d) => <Select id={id} aria-describedby={d} value={speakers} onChange={(e) => setSpeakers(e.target.value)} disabled={busy}>
            <option value="">Not sure</option>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</Select>}</Field>}
        </div>

        {mode === 'record' && (recording
          ? <div className="grid gap-2 rounded-[14px] bg-sunken px-4 py-3 text-sm">
              <p><strong>Recording kept in this browser</strong> ({Math.round(recording.blob.size / 1024 / 1024 * 10) / 10} MB). It could not be uploaded yet; try again, or save a copy so nothing is lost.</p>
              <div><Button onClick={() => saveBlob(recording.blob, `meeting-${when.slice(0, 10)}.${recording.mime.includes('mp4') ? 'm4a' : 'webm'}`)}><Download size={16} aria-hidden="true" />Save a copy</Button></div>
            </div>
          : <Recorder disabled={!transcribes || progress !== null} onActive={setLive} onDone={(r) => { setRecording(r); void send(r); }} />)}

        {mode === 'upload' && (
          <Field label="Recording" hint={`MP3, M4A, WAV, WebM, OGG or FLAC, up to ${caps.data?.maxUploadMb ?? 200} MB. Speakers are told apart automatically.`} error={tooBig ? `That file is over ${caps.data?.maxUploadMb} MB.` : undefined}>
            {(id, d) => <input id={id} aria-describedby={d} type="file" accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.webm,.ogg,.flac" disabled={!transcribes || busy}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-sunken file:px-4 file:py-2 file:text-sm file:font-medium" />}
          </Field>
        )}

        {mode === 'paste' && (
          <Field label="Transcript" hint="Paste what Zoom, Meet, Teams or Otter produced, or your own notes. Names before a colon are treated as speakers.">
            {(id, d) => <Textarea id={id} aria-describedby={d} rows={10} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder={'Priya: We want customers to pay by UPI…\nYou: Do you need an admin to manage orders?'} />}
          </Field>
        )}

        {progress !== null && <ProgressBar label="Uploading" basisPoints={Math.round((progress ?? 0) * 10_000)} done={Math.round((progress ?? 0) * 100)} total={100} />}
        <ErrorNote error={error instanceof ApiError || error instanceof Error ? error : null} />
      </div>
    </Dialog>
  );
}
