'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { MoveStageDialog, NewEngagementDialog, useStages } from '@/components/engagement-dialogs';
import { LeadsTabs } from '@/components/leads-tabs';
import { Badge, Button, Card, EmptyState, ErrorNote, PageHeader, Select, Spinner, Table, Td, Th, RowLink, Avatar, Chip, FilterSelect } from '@/components/ui';
import { api, Engagement, Paged } from '@/lib/api';
import { fmtMoney } from '@/lib/format';

export default function EngagementsPage() {
  return <Suspense fallback={<Spinner />}><EngagementsView /></Suspense>;
}

function EngagementsView() {
  const params = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<'board' | 'list'>('board');
  const [moving, setMoving] = useState<{ e: Engagement; stageId: string } | null>(null);
  const [dragged, setDragged] = useState<Engagement | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const stages = useStages();
  const list = useQuery({ queryKey: ['engagements', 'all'], queryFn: () => api<Paged<Engagement>>('/engagements', { query: { pageSize: 100 } }) });
  const creating = params.get('new') === '1';
  const items = list.data?.items ?? [];

  const tab = (v: 'board' | 'list', label: string) => (
    <button type="button" onClick={() => setView(v)} aria-pressed={view === v}
      className={`h-8 rounded-full px-4 text-sm font-medium ${view === v ? 'groove-on' : 'text-ink-2 hover:text-ink'}`}>{label}</button>
  );

  return (
    <>
      <title>Leads, FreelanceOS</title>
      <PageHeader title="Leads" subtitle="Every opportunity from first conversation to won or lost."
        actions={<><div className="groove flex gap-1 rounded-full p-1">{tab('board', 'Board')}{tab('list', 'List')}</div><Button variant="primary" onClick={() => router.push('/engagements?new=1')}>New lead</Button></>} />
      <LeadsTabs />
      <ErrorNote error={list.error ?? stages.error} />
      {list.isLoading || stages.isLoading ? <Spinner /> : items.length === 0 ? (
        <Card><EmptyState title="No leads yet" body="Add a lead for a client to track it through your pipeline." action={<Button variant="primary" onClick={() => router.push('/engagements?new=1')}>New lead</Button>} /></Card>
      ) : view === 'board' ? (
        <div className="-mx-2 overflow-x-auto px-2 pb-2">
          <div className="flex gap-5" style={{ minWidth: 'max-content' }}>
            {stages.data?.map((s) => {
              const col = items.filter((e) => e.stage.id === s.id);
              return (
                <section key={s.id} aria-label={`${s.name}, ${col.length} leads`}
                  className={`flex w-[280px] shrink-0 flex-col gap-3 rounded-[22px] p-2 transition-colors ${over === s.id ? 'bg-lilac-50 ring-2 ring-lilac-300' : ''}`}
                  onDragOver={(ev) => { if (dragged && dragged.stage.id !== s.id) { ev.preventDefault(); setOver(s.id); } }}
                  onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setOver(null); }}
                  onDrop={(ev) => { ev.preventDefault(); setOver(null); if (dragged && dragged.stage.id !== s.id) setMoving({ e: dragged, stageId: s.id }); }}>
                  <h2 className={`flex h-10 items-center gap-2 self-start rounded-full pl-4 pr-2 text-[13px] font-medium ${s.kind === 'WON' ? 'bg-mint-50 text-mint-ink' : s.kind === 'LOST' ? 'bg-danger-soft text-danger' : 'bg-card shadow-[inset_0_0_0_1px_var(--line)]'}`}>{s.name}<Chip n={col.length} /></h2>
                  {col.map((e) => (
                    // Drag a card onto another column to move it; the stage select stays as the keyboard/touch path.
                    <article key={e.id} draggable onDragStart={(ev) => { ev.dataTransfer.setData('text/lead', e.id); ev.dataTransfer.effectAllowed = 'move'; setDragged(e); }} onDragEnd={() => { setDragged(null); setOver(null); }}
                      className={`relative flex cursor-grab flex-col gap-2.5 rounded-[18px] bg-card p-4 shadow-card transition-transform duration-100 hover:-translate-y-px active:cursor-grabbing ${dragged?.id === e.id ? 'opacity-50' : ''}`}>
                      {/* The whole card opens the engagement; the stage control sits above the link layer. */}
                      <Link href={`/engagements/${e.id}`} draggable={false} className="text-[15px] font-semibold leading-snug tracking-[-0.01em] after:absolute after:inset-0 after:rounded-[18px]">{e.title}</Link>
                      <div className="flex items-center gap-2 text-[13px] text-muted"><Avatar name={e.client.name} size={22} ring={false} />{e.client.name}</div>
                      <div className="fig text-[17px] font-semibold tracking-[-0.02em]">{fmtMoney(e.estimatedValue)}</div>
                      <FilterSelect label={`Move ${e.title} to another stage`} value={e.stage.id} className="relative z-10 h-8 w-full text-[12px]"
                        onChange={(ev) => ev.target.value !== e.stage.id && setMoving({ e, stageId: ev.target.value })}>
                        {stages.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </FilterSelect>
                    </article>
                  ))}
                  {col.length === 0 && <p className="hatch rounded-[18px] px-4 py-6 text-center text-[13px] text-muted">Nothing here.</p>}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <Card className="py-6">
          <Table minWidth={720}>
            <thead><tr><Th>Lead</Th><Th>Client</Th><Th>Stage</Th><Th right>Estimated value</Th></tr></thead>
            <tbody>{items.map((e) => (
              <RowLink key={e.id} href={`/engagements/${e.id}`}>
                <Td><Link href={`/engagements/${e.id}`} className="font-medium hover:text-accent hover:underline">{e.title}</Link></Td>
                <Td><Link href={`/clients/${e.client.id}`} className="hover:underline">{e.client.name}</Link></Td>
                <Td><Badge tone={e.stage.kind === 'WON' ? 'success' : e.stage.kind === 'LOST' ? 'danger' : 'neutral'}>{e.stage.name}</Badge></Td>
                <Td right>{fmtMoney(e.estimatedValue)}</Td>
              </RowLink>))}</tbody>
          </Table>
        </Card>
      )}

      <NewEngagementDialog open={creating} onClose={() => router.replace('/engagements')} defaultClientId={params.get('clientId') ?? undefined} />
      {moving && <MoveStageDialog engagement={moving.e} stageId={moving.stageId} onClose={() => setMoving(null)} />}
    </>
  );
}
