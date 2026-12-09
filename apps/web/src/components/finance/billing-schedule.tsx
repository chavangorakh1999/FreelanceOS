'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WhoSees } from '@/components/who-sees';
import { Badge, Button, Card, CardHead, Dialog, ErrorNote, Spinner, Table, Td, Th } from '@/components/ui';
import { api, fetchFile, ScheduleRow } from '@/lib/api';
import { PdfPreviewButton } from '@/components/pdf-preview';
import { fmtMoney } from '@/lib/format';

/**
 * What this project will bill, from what the client agreed to: each accepted proposal's payment terms and each approved
 * change with a cost. Each is drafted as an invoice automatically; release one when it falls due (issue, then send).
 */
export function BillingSchedule({ projectId, clientId, closed }: { projectId: string; clientId: string; closed: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['billing-schedule', projectId], queryFn: () => api<{ rows: ScheduleRow[] }>(`/projects/${projectId}/billing-schedule`) });
  const [releasing, setReleasing] = useState<ScheduleRow | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['billing-schedule', projectId] }); void qc.invalidateQueries({ queryKey: ['invoices'] }); };
  const redraft = useMutation({
    mutationFn: (r: ScheduleRow) => api(`/projects/${projectId}/billing-schedule/draft`, { body: r.termId ? { termId: r.termId } : { changeRequestId: r.changeRequestId } }),
    onSuccess: refresh,
  });
  const rows = q.data?.rows ?? [];
  if (q.isSuccess && rows.length === 0) return null; // nothing agreed yet: the invoices card explains what to do
  const drafts = rows.filter((r) => r.invoice?.status === 'DRAFT').length;
  return (
    <Card className="py-6" aria-labelledby="bs-h">
      <div className="px-6 pb-4">
        <CardHead id="bs-h" icon={<CalendarClock size={18} />} title="Billing schedule" />
        <p className="mt-2 text-ink-2">
          Payments the client agreed to, from accepted proposals and approved changes. Each one is drafted for you;
          {drafts > 0 ? ` ${drafts === 1 ? 'one is' : `${drafts} are`} waiting to be released.` : ' release them as they fall due.'}
        </p>
      </div>
      <ErrorNote error={q.error ?? redraft.error} />
      {q.isLoading ? <Spinner /> : (
        <Table minWidth={680}>
          <thead><tr><Th>Payment</Th><Th>From</Th><Th right>Before tax</Th><Th>Invoice</Th><Th right><span className="sr-only">Action</span></Th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              <Td><span className="font-medium">{r.label}</span>{r.share && <span className="ml-2 text-muted">{r.share}</span>}</Td>
              <Td><Link className="text-lilac-ink hover:underline" href={r.source.type === 'proposal' ? `/proposals/${r.source.id}` : `/change-requests/${r.source.id}`}>{r.source.label}</Link></Td>
              <Td right>{r.beforeTax && !r.billedFromTime ? fmtMoney(r.beforeTax) : <span className="text-muted">From time logged</span>}</Td>
              <Td><InvoiceCell r={r} /></Td>
              <Td right>
                {r.invoice?.status === 'DRAFT' && !closed && <Button variant="primary" onClick={() => setReleasing(r)}>Release…</Button>}
                {!r.invoice && !r.billedFromTime && !closed && <Button onClick={() => redraft.mutate(r)} disabled={redraft.isPending}>Draft invoice</Button>}
              </Td>
            </tr>))}
          </tbody>
        </Table>)}
      {releasing?.invoice && <ReleaseDialog row={releasing} clientId={clientId} projectId={projectId} onClose={() => setReleasing(null)} onDone={() => { setReleasing(null); refresh(); }} />}
    </Card>
  );
}

function InvoiceCell({ r }: { r: ScheduleRow }) {
  const i = r.invoice;
  if (!i) return <span className="text-muted">{r.billedFromTime ? 'Bill hours from the Time tab' : 'Not drafted'}</span>;
  const tone = i.status === 'DRAFT' ? 'warn' : i.shared ? 'success' : 'info';
  const word = i.status === 'DRAFT' ? 'Draft' : i.shared ? 'Sent' : 'Issued, not sent';
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Link href={`/invoices/${i.id}`} className="font-medium hover:text-accent hover:underline">{i.number ?? 'Draft invoice'}</Link>
      <Badge tone={tone}>{word}</Badge>
      <span className="text-muted">{fmtMoney(i.total)}</span>
    </span>
  );
}

/** Release = issue (number + lock) and, usually, send to the client in the same step. */
function ReleaseDialog({ row, clientId, projectId, onClose, onDone }: { row: ScheduleRow; clientId: string; projectId: string; onClose: () => void; onDone: () => void }) {
  const id = row.invoice!.id;
  const m = useMutation({
    mutationFn: async (send: boolean) => {
      await api(`/invoices/${id}/issue`, { body: {} });
      if (send) await api(`/invoices/${id}/share`, { method: 'POST' });
    },
    onSuccess: onDone,
  });
  return (
    <Dialog open onClose={onClose} title={`Release “${row.label}”`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button onClick={() => m.mutate(false)} disabled={m.isPending}>Issue only</Button><Button variant="primary" onClick={() => m.mutate(true)} disabled={m.isPending}>{m.isPending ? 'Releasing…' : 'Issue and send to client'}</Button></>}>
      <p className="mb-4 text-ink-2">
        This issues the draft for <strong>{fmtMoney(row.invoice!.total)}</strong> dated today: it gets the next invoice number and is locked.
        To change lines or dates first, <Link className="text-lilac-ink underline" href={`/invoices/${id}`}>open the draft</Link>.
      </p>
      <div className="mb-4"><PdfPreviewButton title={`Preview: ${row.label}`} load={() => fetchFile(`/invoices/${id}/pdf`, 'draft-invoice.pdf')} note="It is marked DRAFT here and gets its number when you release it." /></div>
      <WhoSees clientId={clientId} projectIds={[projectId]} what="the invoice once sent" />
      <div className="mt-3"><ErrorNote error={m.error} /></div>
    </Dialog>
  );
}
