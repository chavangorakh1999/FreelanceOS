'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog, ErrorNote, Field, Input, Select } from '@/components/ui';
import { api, Paged, ProjectSummary } from '@/lib/api';
import { hm, parseDuration } from '@/lib/time';

const LAST = 'fos.lastTimeProject';
const today = () => new Date().toLocaleDateString('en-CA');

/** Log hours (or start the timer) on any project from anywhere; the last project used is picked for you. */
export function LogTimeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ['projects', 'for-time'], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { pageSize: 50 } }), enabled: open });
  const live = (projects.data?.items ?? []).filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED');
  const [projectId, setProjectId] = useState('');
  const [dur, setDur] = useState('');
  const [what, setWhat] = useState('');
  const [date, setDate] = useState(today());
  const [billable, setBillable] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!open || projectId || !live.length) return;
    let last: string | null = null; try { last = localStorage.getItem(LAST); } catch { /* unavailable */ }
    setProjectId(live.find((p) => p.id === last)?.id ?? live[0]!.id);
  }, [open, live.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const minutes = parseDuration(dur);
  const remember = () => { try { localStorage.setItem(LAST, projectId); } catch { /* unavailable */ } };
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['time'] }); void qc.invalidateQueries({ queryKey: ['time-running'] }); };
  const add = useMutation({
    mutationFn: () => api(`/projects/${projectId}/time`, { body: { date, minutes, description: what || undefined, billable } }),
    onSuccess: () => { remember(); refresh(); setDone(`${hm(minutes!)} logged on ${live.find((p) => p.id === projectId)?.name}.`); setDur(''); setWhat(''); },
  });
  const start = useMutation({ mutationFn: () => api(`/projects/${projectId}/time/start`, { body: { description: what || undefined } }), onSuccess: () => { remember(); refresh(); onClose(); } });
  const close = () => { setDone(null); add.reset(); onClose(); };
  return (
    <Dialog open={open} onClose={close} title="Log time"
      footer={<><Button onClick={close}>{done ? 'Done' : 'Cancel'}</Button><Button disabled={!projectId || start.isPending} onClick={() => start.mutate()}><Play size={14} aria-hidden="true" />Start timer</Button><Button variant="primary" type="submit" form="log-time" disabled={!projectId || !minutes || add.isPending}>{add.isPending ? 'Adding…' : `Add${minutes ? ` ${hm(minutes)}` : ''}`}</Button></>}>
      <form id="log-time" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (projectId && minutes && !add.isPending) add.mutate(); }}>
        {done && <p role="status" className="rounded-[18px] px-4 py-3 text-[13px] bg-mint-50 text-mint-ink">{done} Add more, or close.</p>}
        <Field label="Project">{(id) => <Select id={id} value={projectId} onChange={(e) => setProjectId(e.target.value)}>{live.length === 0 && <option value="">No open projects</option>}{live.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.client.name}</option>)}</Select>}</Field>
        <div className="grid grid-cols-[minmax(0,1fr)_160px] gap-3">
          <Field label="Hours" hint="1:30, 1.5h or 90m" error={dur && !minutes ? 'Try 1:30, 1.5h or 90m' : undefined}>{(id, d) => <Input id={id} aria-describedby={d} autoFocus value={dur} onChange={(e) => setDur(e.target.value)} />}</Field>
          <Field label="Date">{(id) => <Input id={id} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        </div>
        <Field label="What did you work on">{(id) => <Input id={id} value={what} maxLength={500} onChange={(e) => setWhat(e.target.value)} />}</Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={billable} onChange={(e) => setBillable(e.target.checked)} />Billable</label>
        <ErrorNote error={add.error ?? start.error} />
      </form>
    </Dialog>
  );
}
