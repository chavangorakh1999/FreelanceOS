'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Card, CardHead, IconButton } from '@/components/ui';
import { api, CalendarEvent } from '@/lib/api';
import { fmtDate } from '@/lib/format';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** What colours a day: money first (rose), then delivery (lilac), then the rest (amber). */
const tone = (es: CalendarEvent[]) => (es.some((e) => e.type === 'invoice') ? 'bg-rose-300' : es.some((e) => e.type === 'milestone') ? 'bg-lilac-300' : 'bg-amber-300');

/**
 * A month at a glance on the dashboard (design system: Calendar): round days, filled where something is due, today ringed.
 * Choosing a day lists what falls on it; the full calendar is one click away.
 */
export function MonthCalendar() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const today = iso(new Date());
  const [picked, setPicked] = useState<string>(today);
  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; }), [start.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const weeks = days[35]!.getMonth() === month.getMonth() ? 6 : 5;
  const shown = days.slice(0, weeks * 7);
  const q = useQuery({
    queryKey: ['calendar', 'dashboard', iso(shown[0]!), iso(shown[shown.length - 1]!)],
    queryFn: () => api<{ events: CalendarEvent[] }>('/calendar', { query: { from: iso(shown[0]!), to: iso(shown[shown.length - 1]!), types: 'milestone,invoice,task,proposal' } }),
    placeholderData: (p) => p,
  });
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of q.data?.events ?? []) { if (e.state === 'done') continue; const k = e.date.slice(0, 10); m.set(k, [...(m.get(k) ?? []), e]); }
    return m;
  }, [q.data]);
  const list = byDay.get(picked) ?? [];
  const next = [...byDay.entries()].filter(([d]) => d >= today).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, es]) => es).slice(0, 3);
  const label = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const short = month.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;

  return (
    <Card className="flex flex-col gap-4 p-5" aria-labelledby="mc-h">
      <CardHead id="mc-h" icon={<CalendarDays size={18} strokeWidth={1.75} />} title="Calendar"
        actions={<>
          <IconButton label="Previous month" tone="plain" className="size-8" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} aria-hidden="true" /></IconButton>
          <span className="whitespace-nowrap text-center text-[13px] font-medium text-ink-2" aria-label={label}>{short}</span>
          <IconButton label="Next month" tone="plain" className="size-8" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} aria-hidden="true" /></IconButton>
        </>} />
      <div role="grid" aria-label={label} className="grid grid-cols-7 gap-1.5 text-center">
        {DOW.map((d) => <span key={d} role="columnheader" className="pb-1 text-[12px] text-muted">{d}</span>)}
        {shown.map((d) => {
          const k = iso(d);
          const inMonth = d.getMonth() === month.getMonth();
          const es = byDay.get(k);
          const isToday = k === today;
          const sel = k === picked;
          const name = `${fmtDate(k, { day: 'numeric', month: 'long' })}${es?.length ? `: ${es.map((e) => e.title).join(', ')}` : ''}`;
          return (
            <button key={k} type="button" role="gridcell" aria-selected={sel} aria-label={name} onClick={() => setPicked(k)}
              className={`mx-auto flex aspect-square w-full max-w-10 items-center justify-center rounded-full text-[13px] tabular-nums transition-transform hover:scale-105
                ${!inMonth ? 'hatch text-transparent' : sel ? 'btn-ink font-semibold' : es ? `${tone(es)} font-semibold text-ink` : 'bg-sunken text-ink-2'}
                ${isToday && !sel ? 'ring-2 ring-ink ring-inset' : ''}`}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-[12px] text-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-rose-300" />Invoice due</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-lilac-300" />Milestone</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-amber-300" />Task or proposal</span>
      </div>
      <div className="border-t border-line pt-3">
        <h3 className="mb-1 text-[13px] font-medium text-muted">{picked === today ? 'Coming up' : fmtDate(picked, { day: 'numeric', month: 'long' })}</h3>
        <ul className="flex flex-col">
          {(picked === today ? next : list).length === 0 && <li className="py-1.5 text-[13px] text-muted">{picked === today ? 'Nothing due this month.' : 'Nothing due that day.'}</li>}
          {(picked === today ? next : list).map((e) => (
            <li key={e.id}><Link href={e.href} className="-mx-2 flex items-center justify-between gap-3 rounded-full px-2 py-1.5 hover:bg-sunken">
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{e.title}</span><span className="block truncate text-[12px] text-muted">{e.subtitle}</span></span>
              <span className={`shrink-0 text-[12px] ${e.state === 'overdue' ? 'font-semibold text-danger' : 'text-muted'}`}>{e.state === 'overdue' ? 'Overdue' : fmtDate(e.date, { day: '2-digit', month: 'short' })}</span>
            </Link></li>
          ))}
        </ul>
        <Link href={`/calendar?month=${monthKey}`} className="mt-1 inline-block text-[13px] font-medium text-lilac-ink hover:underline">Open calendar</Link>
      </div>
    </Card>
  );
}
