'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Square } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Running, useElapsed } from '@/components/project/time-tab';

/** A running timer follows you around the app, so it is never forgotten. */
export function RunningTimer() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['time-running'], queryFn: () => api<Running>('/time/running').then((r) => (r && 'id' in r ? r : null)), refetchInterval: 60_000 });
  const stop = useMutation({ mutationFn: (id: string) => api(`/time/${id}/stop`, { method: 'POST' }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['time-running'] }); void qc.invalidateQueries({ queryKey: ['time'] }); } });
  const elapsed = useElapsed(q.data?.runningSince);
  if (!q.data) return null;
  return (
    <div className="glow-lilac flex h-10 items-center gap-2 rounded-full pl-3.5 pr-1 text-sm">
      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-lilac-ink" />
      <Link href={`/projects/${q.data.project.id}?tab=time`} className="fig font-semibold hover:underline" title={`Timer on ${q.data.project.name}`}>{elapsed}</Link>
      <span className="hidden max-w-40 truncate text-ink-2 xl:inline">{q.data.project.name}</span>
      <button type="button" aria-label="Stop timer" disabled={stop.isPending} onClick={() => stop.mutate(q.data!.id)} className="tag-urgent flex size-8 items-center justify-center rounded-full"><Square size={12} fill="currentColor" aria-hidden="true" /></button>
    </div>
  );
}
