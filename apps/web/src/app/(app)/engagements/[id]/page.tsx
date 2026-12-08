'use client';

import { BILLING_CHOICES } from '@/lib/billing';
import { LinkedRecords } from '@/components/linked-records';
import { ProjectBadge, ProposalBadge } from '@/components/status';
import { Crumbs } from '@/components/crumbs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { MoveStageDialog, useStages } from '@/components/engagement-dialogs';
import { Badge, Button, Card, ErrorNote, Field, Input, PageHeader, Select, Spinner, btnSecondary } from '@/components/ui';
import { api, Engagement, unlessNotFound } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

export default function EngagementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const stages = useStages();
  const q = useQuery({ queryKey: ['engagement', id], queryFn: () => api<Engagement>(`/engagements/${id}`) });
  const [target, setTarget] = useState<string | null>(null);
  const [req, setReq] = useState('');
  const [reqKind, setReqKind] = useState('REQUIREMENT');
  const addReq = useMutation({
    mutationFn: () => api(`/engagements/${id}/requirements`, { body: { title: req, kind: reqKind } }),
    onSuccess: () => { setReq(''); void qc.invalidateQueries({ queryKey: ['engagement', id] }); },
  });

  const router = useRouter();
  // A new project is billed the way chosen here; its proposal starts from a matching template and payment terms.
  const [billing, setBilling] = useState('FIXED');
  const write = useMutation({
    mutationFn: async () => {
      const projectId = q.data?.projects?.[0]?.id ?? (await api<{ id: string }>('/projects', { body: { engagementId: id, billingModel: billing } })).id;
      return api<{ id: string }>('/proposals', { body: { projectId, title: q.data!.title, quick: true } });
    },
    onSuccess: (p) => { void qc.invalidateQueries({ queryKey: ['engagement', id] }); router.push(`/proposals/${p.id}`); },
  });
  const start = useMutation({
    mutationFn: () => api<{ id: string }>('/projects', { body: { engagementId: id, billingModel: billing } }),
    onSuccess: (p) => { void qc.invalidateQueries({ queryKey: ['engagement', id] }); router.push(`/projects/${p.id}?tab=proposals`); },
  });

  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <><PageHeader title="Lead not found" subtitle="It may have been removed, or the link is incomplete." /><ErrorNote error={unlessNotFound(q.error)} /><Link href="/engagements" className="text-accent hover:underline">Back to leads</Link></>;
  const e = q.data;
  const stageName = (sid: string | null) => stages.data?.find((s) => s.id === sid)?.name ?? 'None';

  return (
    <>
      <title>{`${e.title}, FreelanceOS`}</title>
      <Crumbs items={[{ label: 'Leads', href: '/engagements' }, { label: e.title }]} />
      <PageHeader title={e.title}
        subtitle={e.description ?? undefined}
        actions={<>
          <Select aria-label="Stage" value={e.stage.id} className="w-44" onChange={(ev) => ev.target.value !== e.stage.id && setTarget(ev.target.value)}>
            {stages.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          {/* A lead becomes a project; its proposal, agreement and everything after are made inside that project. */}
          {!e.projects?.[0] && <Select aria-label="Billed as" title="How the project will be billed" value={billing} className="w-44" onChange={(ev) => setBilling(ev.target.value)}>
            {BILLING_CHOICES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</Select>}
          {e.projects?.[0] ? <Link href={`/projects/${e.projects[0].id}`} className={btnSecondary}>Open project</Link>
            : <Button disabled={start.isPending || write.isPending} onClick={() => start.mutate()}>{start.isPending ? 'Starting…' : 'Start project only'}</Button>}
          {/* The usual next step in one click: the project is started if needed and a ready-to-send draft opens. */}
          <Button variant="primary" disabled={write.isPending || start.isPending} onClick={() => write.mutate()}>{write.isPending ? 'Preparing…' : 'Write proposal'}</Button>
        </>} />
      <div className="-mt-3 flex flex-wrap items-center gap-2">
        <Badge tone={e.stage.kind === 'WON' ? 'success' : e.stage.kind === 'LOST' ? 'danger' : 'info'}>{e.stage.name}</Badge>
        <Link href={`/clients/${e.client.id}`} className="font-medium text-accent hover:underline">{e.client.name}</Link>
        <span className="text-muted"> Estimated {fmtMoney(e.estimatedValue)}</span>
      </div>
      <ErrorNote error={start.error ?? write.error} />
      {e.lostReason && <p className="rounded-[18px] px-4 py-3 text-sm bg-danger-soft text-danger">Lost: {e.lostReason}</p>}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-6">
          <Card className="p-6" aria-labelledby="req-h">
            <h2 id="req-h" className="mb-4 text-[17px] font-semibold">Requirements &amp; discovery notes</h2>
            {e.requirements?.length === 0 && <p className="mb-4 text-muted">Nothing captured yet.</p>}
            <ul className="mb-5 flex flex-col gap-3">
              {e.requirements?.map((r) => <li key={r.id} className="flex items-start gap-3"><Badge tone={r.kind === 'REQUIREMENT' ? 'info' : 'neutral'}>{r.kind === 'REQUIREMENT' ? 'Requirement' : 'Note'}</Badge><span>{r.title}</span></li>)}
            </ul>
            <form className="flex flex-wrap items-end gap-3" onSubmit={(ev) => { ev.preventDefault(); addReq.mutate(); }}>
              <div className="w-40"><Field label="Type">{(fid) => <Select id={fid} value={reqKind} onChange={(ev) => setReqKind(ev.target.value)}><option value="REQUIREMENT">Requirement</option><option value="DISCOVERY_NOTE">Discovery note</option></Select>}</Field></div>
              <div className="min-w-[200px] flex-1"><Field label="Add">{(fid) => <Input id={fid} required value={req} onChange={(ev) => setReq(ev.target.value)} />}</Field></div>
              <Button type="submit" disabled={addReq.isPending || !req.trim()}>Add</Button>
            </form>
            <ErrorNote error={addReq.error} />
          </Card>
        </div>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-6">
          <Card className="p-6" aria-labelledby="hist-h">
            <h2 id="hist-h" className="mb-4 text-[17px] font-semibold">Stage history</h2>
            <ol className="flex flex-col gap-4">
              {e.stageHistory?.map((h, i) => (
                <li key={h.id} className="flex gap-3">
                  <span aria-hidden="true" className={`mt-1.5 size-2.5 shrink-0 rounded-full ${i === 0 ? 'bg-accent' : 'bg-line-strong'}`} />
                  <div>
                    <div className="font-medium">{h.fromStageId ? `${stageName(h.fromStageId)} → ${stageName(h.toStageId)}` : `Created in ${stageName(h.toStageId)}`}</div>
                    {h.reason && <div className="text-ink-2">{h.reason}</div>}
                    <div className="text-[13px] text-muted">{fmtDateTime(h.createdAt)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="p-6" aria-labelledby="d-h">
            <h2 id="d-h" className="mb-4 text-[17px] font-semibold">Details</h2>
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-3">
              <dt className="text-muted">Category</dt><dd>{e.serviceCategory ?? 'None'}</dd>
              <dt className="text-muted">Source</dt><dd>{e.source ?? 'None'}</dd>
              <dt className="text-muted">Follow-up</dt><dd>{e.followUpAt ? fmtDate(e.followUpAt) : 'None'}</dd>
              <dt className="text-muted">Currency</dt><dd>{e.currency}</dd>
            </dl>
            <LinkedRecords rows={[
              ...(e.proposals ?? []).map((x) => ({ kind: 'Proposal', label: x.number, href: `/proposals/${x.id}`, status: <ProposalBadge status={x.status} /> })),
              ...(e.projects ?? []).map((x) => ({ kind: 'Project', label: x.name, href: `/projects/${x.id}`, status: <ProjectBadge status={x.status} /> })),
            ]} />
          </Card>
        </div>
      </div>
      {target && <MoveStageDialog engagement={e} stageId={target} onClose={() => setTarget(null)} />}
    </>
  );
}
