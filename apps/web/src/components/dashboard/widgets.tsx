'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Clock, Plus, Square } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { LogTimeDialog } from '@/components/log-time-dialog';
import { Running, useElapsed } from '@/components/project/time-tab';
import { IconButton, Widget } from '@/components/ui';
import { api, MoneyJson } from '@/lib/api';
import { fmtMoney } from '@/lib/format';

/** The running timer, large; or a way to log time when none runs (design system: Widget, lilac). */
export function TimerWidget() {
  const qc = useQueryClient();
  const [logging, setLogging] = useState(false);
  const q = useQuery({ queryKey: ['time-running'], queryFn: () => api<Running>('/time/running').then((r) => (r && 'id' in r ? r : null)), refetchInterval: 60_000 });
  const stop = useMutation({ mutationFn: (id: string) => api(`/time/${id}/stop`, { method: 'POST' }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['time-running'] }); void qc.invalidateQueries({ queryKey: ['time'] }); } });
  const elapsed = useElapsed(q.data?.runningSince);
  const r = q.data;
  return (
    <Widget glow="lilac" icon={<Clock size={18} strokeWidth={1.75} />} title="Timer" aria-label="Timer">
      {r ? (
        <div className="mt-auto flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="fig text-[40px] font-semibold leading-[44px] tracking-[-0.03em]" aria-live="off">{elapsed}</div>
            <Link href={`/projects/${r.project.id}?tab=time`} className="block truncate text-[13px] text-ink-2 hover:underline">{r.project.name}{r.description ? `, ${r.description}` : ''}</Link>
          </div>
          <button type="button" aria-label="Stop timer" title="Stop timer" disabled={stop.isPending} onClick={() => stop.mutate(r.id)} className="tag-urgent flex size-11 shrink-0 items-center justify-center rounded-full shadow-pill"><Square size={14} fill="currentColor" aria-hidden="true" /></button>
        </div>
      ) : (
        <div className="mt-auto flex items-end justify-between gap-3">
          <div><div className="fig text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-ink/40">0:00</div><p className="text-[13px] text-ink-2">No timer running.</p></div>
          <IconButton label="Log time" onClick={() => setLogging(true)} className="size-11 bg-card/80 hover:bg-card"><Plus size={18} aria-hidden="true" /></IconButton>
        </div>
      )}
      <LogTimeDialog open={logging} onClose={() => setLogging(false)} />
    </Widget>
  );
}

/** What clients owe right now, and whether any of it is late (design system: Widget, rose). */
export function OwedWidget({ outstanding, open, overdue, overdueCount }: { outstanding: MoneyJson; open: number; overdue: MoneyJson; overdueCount: number }) {
  return (
    <Widget glow="rose" icon={<Banknote size={18} strokeWidth={1.75} />} title="Owed to you" aria-label="Owed to you">
      <div className="mt-auto">
        <Link href="/finance?tab=invoices&view=open" className="fig block text-[34px] font-semibold leading-[40px] tracking-[-0.03em] hover:underline">{fmtMoney(outstanding)}</Link>
        <p className="text-[13px] text-ink-2">{open === 0 ? 'Nothing owed.' : `${open} open invoice${open === 1 ? '' : 's'}, ${overdueCount ? `${fmtMoney(overdue)} overdue` : 'none overdue'}`}</p>
      </div>
    </Widget>
  );
}
