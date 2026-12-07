'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Receipt } from 'lucide-react';
import Link from 'next/link';
import { ProjectBadge } from '@/components/status';
import { Avatar, Badge, PriorityTag } from '@/components/ui';
import { api, Paged, ProjectSummary } from '@/lib/api';
import { fmtDate } from '@/lib/format';

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA');
/** The target date as a tag: the gradient Due pill when it is late or within a week. */
function TargetTag({ date }: { date: string | null }) {
  if (!date) return null;
  const d = date.slice(0, 10), label = fmtDate(date, { day: 'numeric', month: 'short' });
  if (d < day()) return <PriorityTag kind="due">Late, {label}</PriorityTag>;
  if (d <= day(7)) return <PriorityTag kind="due">Due {label}</PriorityTag>;
  return <Badge>Due {label}</Badge>;
}

/** The projects you are working on, as task cards (design system: Card), with the two tabs used most often. */
export function RecentProjects() {
  const q = useQuery({ queryKey: ['projects', 'recent'], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { pageSize: 8 } }) });
  const live = (q.data?.items ?? []).filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED').slice(0, 4);
  if (!live.length) return null;
  return (
    <section aria-labelledby="rp-h" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between"><h2 id="rp-h" className="text-[17px] font-semibold">Recent projects</h2><Link href="/projects" className="text-sm font-medium text-lilac-ink hover:underline">All projects</Link></div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
        {live.map((p) => (
          <li key={p.id} className="relative flex flex-col gap-3 rounded-card bg-card p-5 shadow-card transition-transform hover:-translate-y-px">
            <div className="flex flex-wrap gap-1.5"><ProjectBadge status={p.status} /><TargetTag date={p.targetDate} /></div>
            <div>
              <Link href={`/projects/${p.id}`} className="block text-[20px] font-semibold leading-[26px] tracking-[-0.02em] after:absolute after:inset-0 after:rounded-card">{p.name}</Link>
              <span className="mt-1 flex items-center gap-2 text-[13px] text-muted"><Avatar name={p.client.name} size={22} ring={false} />{p.client.name}</span>
            </div>
            <div className="mt-auto flex items-center gap-4 border-t border-line pt-3 text-[13px] text-muted">
              <Link href={`/projects/${p.id}?tab=time`} className="relative z-10 inline-flex items-center gap-1.5 hover:text-ink"><Clock size={15} aria-hidden="true" />Time</Link>
              <Link href={`/projects/${p.id}?tab=invoices`} className="relative z-10 inline-flex items-center gap-1.5 hover:text-ink"><Receipt size={15} aria-hidden="true" />Invoices</Link>
              <span className="ml-auto inline-flex items-center gap-1.5" title="Tasks done"><CheckCircle2 size={15} aria-hidden="true" />{p.progress.done}/{p.progress.total}</span>
            </div>
          </li>))}
      </ul>
    </section>
  );
}
