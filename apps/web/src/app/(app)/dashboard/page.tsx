'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { GettingStarted } from '@/components/getting-started';
import { RecentProjects } from '@/components/recent-projects';
import { MonthCalendar } from '@/components/dashboard/month-calendar';
import { OwedWidget, TimerWidget } from '@/components/dashboard/widgets';
import { Badge, Card, EmptyState, ErrorNote, PageHeader, Select, Spinner, CardHead, Chip } from '@/components/ui';
import { api, Dashboard } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { describeAction, fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

/** A ruled ledger rather than a row of tiles: label and note on the left, the figure on the right in tabular type. */
function Ledger({ title, rows }: { title: string; rows: { label: string; note?: string; value: string; warn?: boolean; href?: string }[] }) {
  return (
    <Card className="p-5" aria-label={title}>
      <h2 className="mb-1 text-[17px] font-semibold">{title}</h2>
      <dl>
        {rows.map((r) => (
          <div key={r.label} className="relative -mx-2 flex items-baseline justify-between gap-4 rounded-[14px] border-b border-line px-2 py-3 last:border-b-0 has-[a:hover]:bg-sunken">
            <dt>{r.href ? <Link href={r.href} className="font-medium after:absolute after:inset-0 hover:underline">{r.label}</Link> : <span className="font-medium">{r.label}</span>}{r.note && <span className={`block text-[13px] ${r.warn ? 'text-warn-ink' : 'text-muted'}`}>{r.note}</span>}</dt>
            <dd className={`fig flex items-center gap-1 text-right text-[17px] font-semibold tracking-[-0.02em] ${r.warn ? 'text-warn-ink' : ''}`}>{r.value}{r.href && <ChevronRight size={16} aria-hidden="true" className="text-muted" />}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Row({ href, title, meta, tag }: { href: string; title: string; meta: string; tag: React.ReactNode }) {
  return (
    <li><Link href={href} className="group -mx-2 flex items-center justify-between gap-3 rounded-[14px] px-2 py-2.5 hover:bg-sunken">
      <span className="min-w-0"><span className="block truncate font-medium group-hover:underline">{title}</span><span className="block truncate text-[13px] text-muted">{meta}</span></span>
      <span className="flex shrink-0 items-center gap-2">{tag}<ChevronRight size={16} aria-hidden="true" className="text-muted" /></span>
    </Link></li>
  );
}

/** PRD §7.2: what needs the owner, before any figure. What is coming up lives in the calendar beside it. */
function Attention({ d }: { d: Dashboard }) {
  const a = d.attention;
  const count = a.overdueInvoices.length + a.proposalsAwaitingClient.length + a.changesToAssess.length + a.scopeInReview.length;
  return (
    <Card className="flex flex-col gap-3 p-5" aria-labelledby="att-h">
      <CardHead id="att-h" icon={<Inbox size={18} strokeWidth={1.75} />} title={<span className="inline-flex items-center gap-2">Needs attention {count > 0 && <Chip n={count} />}</span>} />
      {count === 0 ? <p className="flex items-center gap-2 py-2 text-muted"><CheckCircle2 size={18} aria-hidden="true" className="text-mint-ink" />Nothing is waiting on you.</p> : (
        <ul className="flex flex-col">
          {a.overdueInvoices.map((i) => <Row key={i.id} href={`/invoices/${i.id}`} title={`${i.number} is overdue`} meta={`${i.client}, ${fmtMoney(i.outstanding)} outstanding${i.dueDate ? `, due ${fmtDate(i.dueDate)}` : ''}`} tag={<Badge tone="danger">Overdue</Badge>} />)}
          {a.changesToAssess.map((c) => <Row key={c.id} href={`/change-requests/${c.id}`} title={`${c.number}: ${c.title}`} meta={c.project} tag={<Badge tone="info">Assess impact</Badge>} />)}
          {a.scopeInReview.map((s) => <Row key={s.projectId} href={`/projects/${s.projectId}?tab=scope`} title={`Scope version ${s.versionNumber} is with the client`} meta={s.project} tag={<Badge tone="info">In review</Badge>} />)}
          {a.proposalsAwaitingClient.map((p) => <Row key={p.id} href={`/proposals/${p.id}`} title={p.title} meta={`${p.number}, ${p.client}`} tag={<Badge tone="warn">Awaiting client</Badge>} />)}
        </ul>
      )}
    </Card>
  );
}

/** PRD §7.2 P1: date filters. Periods are calendar dates in the browser; the API applies them to invoiced and received only. */
const PERIODS = { fy: 'This financial year', month: 'This month', d30: 'Last 30 days', d90: 'Last 90 days', year: 'This calendar year' } as const;
type Period = keyof typeof PERIODS;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function rangeOf(p: Period): { from?: string; to?: string } {
  const now = new Date();
  if (p === 'fy') return {}; // the workspace's own financial year, decided by the server
  if (p === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
  if (p === 'year') return { from: iso(new Date(now.getFullYear(), 0, 1)), to: iso(now) };
  const days = p === 'd30' ? 29 : 89;
  return { from: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days)), to: iso(now) };
}

export default function DashboardPage() {
  const me = useMe();
  const [period, setPeriod] = useState<Period>('fy');
  const { data, error, isLoading } = useQuery({ queryKey: ['dashboard', period], queryFn: () => api<Dashboard>('/dashboard', { query: rangeOf(period) }), placeholderData: (p) => p });

  const fin = data?.finance.currencies[0];
  const open = data?.pipeline.filter((p) => p.kind === 'OPEN' || p.kind === 'ON_HOLD') ?? [];
  // Pipeline value is shown per currency: no cross-currency total without a stated FX rule.
  const valueByCurrency = new Map<string, bigint>();
  for (const p of open) for (const v of p.valueByCurrency) valueByCurrency.set(v.currency, (valueByCurrency.get(v.currency) ?? 0n) + BigInt(v.amountMinor));

  return (
    <>
      <title>Overview, FreelanceOS</title>
      <PageHeader title="Overview" subtitle={`${data && data.activeClients === 0 && data.activeProjects === 0 ? 'Welcome' : 'Welcome back'}, ${me.user.name.split(' ')[0]}. Here’s where things stand.`}
        actions={<Select aria-label="Period for invoiced and cash received" className="w-52" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          {(Object.keys(PERIODS) as Period[]).map((k) => <option key={k} value={k}>{PERIODS[k]}</option>)}</Select>} />
      <ErrorNote error={error} />
      <GettingStarted />
      {/* Projects and what needs you on the left; the month, the timer and what is owed on the right. */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <RecentProjects />
          {isLoading && <Spinner />}
          {data && <Attention d={data} />}
          {data && fin && <div className="grid gap-5 lg:grid-cols-2">
            <Ledger title="Money" rows={[
              { label: 'Overdue', note: fin.overdueInvoices ? `${fin.overdueInvoices} past due` : 'None', value: fmtMoney(fin.overdue), warn: fin.overdueInvoices > 0, href: '/finance?tab=invoices&view=overdue' },
              { label: 'Outstanding', note: fin.openInvoices ? `${fin.openInvoices} open` : 'Nothing owed', value: fmtMoney(fin.outstanding), href: '/finance?tab=invoices&view=open' },
              { label: 'Invoiced', note: PERIODS[period], value: fmtMoney(fin.invoiced), href: '/finance?tab=invoices' },
              { label: 'Cash received', note: PERIODS[period], value: fmtMoney(fin.cashReceived), href: '/finance?tab=payments' },
              { label: 'Expenses', note: PERIODS[period], value: fmtMoney(fin.expenses), href: '/finance?tab=expenses' },
            ]} />
            <Ledger title="Work" rows={[
              { label: 'Active clients', value: String(data.activeClients), href: '/clients' },
              { label: 'Active projects', value: String(data.activeProjects), href: '/projects' },
              { label: 'Open leads', value: String(data.openEngagements), href: '/engagements' },
              { label: 'Open pipeline value', note: 'Estimate, not revenue', href: '/engagements', value: valueByCurrency.size === 0 ? fmtMoney({ amountMinor: '0', currency: me.workspace.defaultCurrency }) : [...valueByCurrency].map(([c, v]) => fmtMoney({ amountMinor: v.toString(), currency: c })).join(' + ') },
            ]} />
          </div>}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <MonthCalendar />
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
            <TimerWidget />
            {fin && <OwedWidget outstanding={fin.outstanding} open={fin.openInvoices} overdue={fin.overdue} overdueCount={fin.overdueInvoices} />}
          </div>
        </div>
      </div>
      {data && fin && (
        <>
          {data.finance.currencies.length > 1 && <p className="text-[13px] text-muted">Showing {fin.currency}. Other currencies are reported separately on the Finance page and never added together.</p>}

          <div className="flex flex-wrap items-start gap-5">
            <Card className="min-w-0 flex-[999_1_480px] p-5" aria-labelledby="pipe-h">
              <div className="mb-4 flex items-center justify-between">
                <h2 id="pipe-h" className="text-[17px] font-semibold">Pipeline</h2>
                <Link href="/engagements" className="text-sm font-medium text-accent hover:underline">Open pipeline</Link>
              </div>
              <ul className="flex flex-col">
                {data.pipeline.filter((p) => p.kind !== 'LOST').map((p) => (
                  <li key={p.stageId} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted">
                      {p.count} {p.count === 1 ? 'lead' : 'leads'}
                      {p.valueByCurrency.length > 0 && ', ' + p.valueByCurrency.map((v) => fmtMoney({ amountMinor: v.amountMinor, currency: v.currency })).join(' + ')}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="min-w-0 flex-[1_1_320px] p-5" aria-labelledby="act-h">
              <div className="mb-4 flex items-center justify-between">
                <h2 id="act-h" className="text-[17px] font-semibold">Recent activity</h2>
                <Link href="/activity" className="text-sm font-medium text-accent hover:underline">View all</Link>
              </div>
              {data.recentActivity.length === 0 ? <EmptyState title="No activity yet" body="Actions you take will appear here." /> : (
                <ol className="flex flex-col gap-4">
                  {data.recentActivity.map((a, i) => (
                    <li key={a.id} className="flex gap-3">
                      <span aria-hidden="true" className={`mt-1.5 size-2.5 shrink-0 rounded-full ${i === 0 ? 'bg-accent' : 'bg-line-strong'}`} />
                      <div><div className="font-medium">{describeAction(a.action, a.metadata)}</div><div className="text-[13px] text-muted">{fmtDateTime(a.createdAt)}</div></div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
