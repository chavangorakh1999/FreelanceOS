'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ProjectBadge } from '@/components/status';
import { api, Paged, ProjectSummary } from '@/lib/api';

/** The projects you are working on, one click away, with the two tabs used most often. */
export function RecentProjects() {
  const q = useQuery({ queryKey: ['projects', 'recent'], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { pageSize: 8 } }) });
  const live = (q.data?.items ?? []).filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED').slice(0, 4);
  if (!live.length) return null;
  return (
    <section aria-labelledby="rp-h" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between"><h2 id="rp-h" className="text-lg font-semibold">Recent projects</h2><Link href="/projects" className="text-sm font-medium text-accent hover:underline">All projects</Link></div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {live.map((p) => (
          <li key={p.id} className="relative flex flex-col gap-2 rounded-card border border-line bg-card p-4 shadow-card hover:border-line-strong">
            <Link href={`/projects/${p.id}`} className="font-medium after:absolute after:inset-0 after:rounded-card hover:text-accent">{p.name}</Link>
            <span className="text-[13px] text-muted">{p.client.name}</span>
            <div className="flex items-center justify-between gap-2">
              <ProjectBadge status={p.status} />
              <span className="relative z-10 flex gap-3 text-[13px]">
                <Link href={`/projects/${p.id}?tab=time`} className="text-accent hover:underline">Time</Link>
                <Link href={`/projects/${p.id}?tab=invoices`} className="text-accent hover:underline">Invoices</Link>
              </span>
            </div>
          </li>))}
      </ul>
    </section>
  );
}
