'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { DraftsCard } from '@/components/meetings/drafts';
import { MeetingStatusBadge, minutes } from '@/components/meetings/status';
import { TranscriptCard } from '@/components/meetings/transcript';
import { Button, Dialog, ErrorNote, Field, Input, PageHeader, Spinner } from '@/components/ui';
import { api, MeetingCapabilities, MeetingDetail } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

const SOURCE = { RECORDED: 'Recorded in the browser', UPLOADED: 'Uploaded recording', PASTED: 'Pasted transcript' } as const;
const toLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

export default function MeetingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const audio = useRef<HTMLAudioElement>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const caps = useQuery({ queryKey: ['meeting-capabilities'], queryFn: () => api<MeetingCapabilities>('/meetings/capabilities'), staleTime: 300_000 });
  const q = useQuery({
    queryKey: ['meeting', id], queryFn: () => api<MeetingDetail>(`/meetings/${id}`),
    refetchInterval: (x) => (x.state.data?.status === 'TRANSCRIBING' || x.state.data?.notes.some((n) => n.status === 'GENERATING') ? 3000 : false),
  });
  const retry = useMutation({ mutationFn: () => api<MeetingDetail>(`/meetings/${id}/retry`, { method: 'POST' }), onSuccess: (d) => qc.setQueryData(['meeting', id], d) });
  const remove = useMutation({ mutationFn: () => api(`/meetings/${id}`, { method: 'DELETE' }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['meetings'] }); router.push('/meetings'); } });
  const seek = (sec: number) => {
    const a = audio.current;
    if (a) { a.currentTime = sec; void a.play().catch(() => undefined); a.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    document.getElementById('tr-h')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (q.isLoading) return <Spinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const m = q.data;
  const forLinks = [
    m.client && <Link key="c" href={`/clients/${m.client.id}`} className="hover:underline">{m.client.name}</Link>,
    m.project && <Link key="p" href={`/projects/${m.project.id}`} className="hover:underline">{m.project.name}</Link>,
    m.engagement && <Link key="e" href={`/engagements/${m.engagement.id}`} className="hover:underline">{m.engagement.title}</Link>,
  ].filter(Boolean);

  return (
    <>
      <title>{`${m.title}, Meetings, FreelanceOS`}</title>
      <PageHeader title={m.title}
        subtitle={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <MeetingStatusBadge status={m.status} />
          <span>{fmtDateTime(m.occurredAt)}</span>
          {m.durationSec != null && <span>· {minutes(m.durationSec)}</span>}
          <span>· {SOURCE[m.source]}</span>
          {forLinks.length > 0 && <span className="flex gap-2">· {forLinks.flatMap((l, i) => (i ? [<span key={`s${i}`}>/</span>, l] : [l]))}</span>}
        </span>}
        actions={<>
          <Button onClick={() => setRenaming(true)}><Pencil size={15} aria-hidden="true" />Rename</Button>
          <Button onClick={() => setDeleting(true)}><Trash2 size={15} aria-hidden="true" />Delete</Button>
        </>} />
      <ErrorNote error={retry.error} />
      {m.status === 'TRANSCRIBING' && <p className="mb-4 rounded-[14px] bg-sunken px-4 py-3 text-sm text-ink-2" role="status">Transcribing the recording. A one-hour call usually takes a few minutes; you can leave this page and come back.</p>}
      {m.status === 'FAILED' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-[14px] bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <span className="flex-1">{m.error ?? 'The recording could not be transcribed.'}</span>
          {m.hasAudio && <Button disabled={retry.isPending} onClick={() => retry.mutate()}><RotateCcw size={15} aria-hidden="true" />Try again</Button>}
        </div>)}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <TranscriptCard ref={audio} m={m} onSeek={seek} />
        <DraftsCard m={m} ai={caps.data?.ai ?? false} onSeek={seek} />
      </div>
      {renaming && <Rename m={m} onClose={() => setRenaming(false)} />}
      <Dialog open={deleting} onClose={() => setDeleting(false)} title="Delete this meeting?"
        footer={<><Button onClick={() => setDeleting(false)}>Cancel</Button><Button variant="primary" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete meeting</Button></>}>
        <ErrorNote error={remove.error} />
        <p className="text-sm text-ink-2">The recording, transcript and both drafts are deleted for good. Proposals and estimates you already made from them are not affected.</p>
      </Dialog>
    </>
  );
}

function Rename({ m, onClose }: { m: MeetingDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(m.title);
  const [when, setWhen] = useState(toLocal(m.occurredAt));
  const save = useMutation({
    mutationFn: () => api<MeetingDetail>(`/meetings/${m.id}`, { method: 'PATCH', body: { title: title.trim(), ...(when ? { occurredAt: new Date(when).toISOString() } : {}) } }),
    onSuccess: (d) => { qc.setQueryData(['meeting', m.id], d); onClose(); },
  });
  return (
    <Dialog open onClose={onClose} title="Meeting details"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!title.trim() || save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <div className="grid gap-4">
        <ErrorNote error={save.error} />
        <Field label="Title">{(fid) => <Input id={fid} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="When">{(fid) => <Input id={fid} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
