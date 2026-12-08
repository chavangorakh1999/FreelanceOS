'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorNote, Select, Spinner, Table, Td, Th } from '@/components/ui';
import { api, downloadFile, Expense, ExpenseCategory, ExpensePage } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { CATEGORIES, ExpenseDialog } from './expense-dialog';

/** Expenses for one project, or for the whole business with filters. Billed ones are locked and link to their invoice. */
export function ExpenseList({ projectId, closed = false, title = 'Expenses' }: { projectId?: string; closed?: boolean; title?: string }) {
  const qc = useQueryClient();
  const [scope, setScope] = useState<'' | 'none' | 'unbilled'>('');
  const [category, setCategory] = useState<'' | ExpenseCategory>('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [adding, setAdding] = useState(false);
  const query = { projectId, page, pageSize: 50, ...(scope === 'none' ? { project: 'none' } : scope === 'unbilled' ? { billing: 'unbilled' } : {}), ...(category ? { category } : {}) };
  const list = useQuery({ queryKey: ['expenses', query], queryFn: () => api<ExpensePage>('/expenses', { query }), placeholderData: (p) => p });
  const del = useMutation({ mutationFn: (id: string) => api(`/expenses/${id}`, { method: 'DELETE' }), onSuccess: () => { for (const k of ['expenses', 'profit', 'time', 'finance']) void qc.invalidateQueries({ queryKey: [k] }); } });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const add = !closed && <Button onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />Record expense</Button>;
  const filtered = !!scope || !!category;
  return (
    <Card className="py-6" aria-labelledby="exp-h">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4">
        <div><h2 id="exp-h" className="text-[17px] font-semibold">{title}</h2>
          {list.data && list.data.totals.length > 0 && <p className="text-[13px] text-muted">{filtered ? 'Shown' : 'Total'}: {list.data.totals.map((m) => fmtMoney(m)).join(' + ')}</p>}</div>
        <div className="flex flex-wrap items-center gap-2">
          {!projectId && <Select aria-label="Which expenses" className="w-48" value={scope} onChange={(e) => { setScope(e.target.value as typeof scope); setPage(1); }}><option value="">All expenses</option><option value="none">Business (no project)</option><option value="unbilled">Billable, not yet billed</option></Select>}
          {!projectId && <Select aria-label="Category" className="w-52" value={category} onChange={(e) => { setCategory(e.target.value as typeof category); setPage(1); }}><option value="">All categories</option>{(Object.keys(CATEGORIES) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}</Select>}
          {add}
        </div>
      </div>
      <ErrorNote error={list.error ?? del.error} />
      {list.isLoading ? <Spinner /> : list.data?.items.length === 0 ? (
        <EmptyState title={filtered ? 'No expenses match' : 'No expenses yet'} body={projectId ? 'Software, contractors, stock assets: what this project costs comes out of its profit. Billable ones can go on the client’s invoice.' : 'Record what the business spends, on a project or not, to see real profit.'} />
      ) : (
        <Table minWidth={760}>
          <thead><tr><Th>Date</Th><Th>Expense</Th>{!projectId && <Th>Project</Th>}<Th>Billing</Th><Th right>Amount</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>{list.data?.items.map((x) => (
            <tr key={x.id} className="border-b border-line last:border-b-0">
              <Td className="whitespace-nowrap">{fmtDate(x.date)}</Td>
              <Td><div className="font-medium">{x.description}</div><div className="text-[13px] text-muted">{[x.vendor, CATEGORIES[x.category]].filter(Boolean).join(', ')}</div></Td>
              {!projectId && <Td>{x.project ? <Link href={`/projects/${x.project.id}?tab=invoices`} className="hover:underline">{x.project.name}</Link> : <span className="text-muted">Business</span>}</Td>}
              <Td>{x.invoice ? <Link href={`/invoices/${x.invoice.id}`} className="hover:underline"><Badge tone="info">On {x.invoice.number ?? 'a draft'}</Badge></Link> : x.billable ? <Badge tone="warn">To bill</Badge> : <span className="text-muted">Cost</span>}</Td>
              <Td right className="font-medium">{fmtMoney(x.amount)}</Td>
              <Td className="w-32 pr-3"><div className="flex justify-end gap-1">
                {x.receipt && <IconButton label={`Download receipt for ${x.description}`} onClick={() => void downloadFile(`/documents/${x.receipt!.id}/download`, x.receipt!.title)}><Paperclip size={15} aria-hidden="true" /></IconButton>}
                {!x.invoice && !closed && <IconButton label={`Edit ${x.description}`} onClick={() => setEditing(x)}><Pencil size={15} aria-hidden="true" /></IconButton>}
                {!x.invoice && !closed && <IconButton label={`Delete ${x.description}`} onClick={() => { if (window.confirm(`Delete “${x.description}”?`)) del.mutate(x.id); }}><Trash2 size={15} aria-hidden="true" /></IconButton>}
              </div></Td>
            </tr>))}</tbody>
        </Table>)}
      {pages > 1 && <div className="flex items-center justify-end gap-2 px-6 pt-4 text-sm"><Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-muted">Page {page} of {pages}</span><Button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {(adding || editing) && <ExpenseDialog open onClose={() => { setAdding(false); setEditing(null); }} projectId={projectId} expense={editing} />}
    </Card>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="flex size-8 items-center justify-center rounded-control text-muted hover:bg-sunken hover:text-ink">{children}</button>;
}
