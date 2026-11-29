'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Dialog, ErrorNote, Field, Input, Select } from '@/components/ui';
import { api, Expense, ExpenseCategory, Paged, ProjectSummary, upload } from '@/lib/api';
import { CURRENCIES } from '@/lib/currency';
import { useMe } from '@/lib/auth';

export const CATEGORIES: Record<ExpenseCategory, string> = {
  SOFTWARE: 'Software and subscriptions', HOSTING: 'Hosting and domains', CONTRACTOR: 'Contractors', HARDWARE: 'Hardware', TRAVEL: 'Travel',
  MARKETING: 'Marketing', FEES: 'Bank and payment fees', OFFICE: 'Office and internet', OTHER: 'Other',
};
const today = () => new Date().toLocaleDateString('en-CA');
const LAST = 'fos.lastExpense';

/**
 * Record (or edit) money spent. With `projectId` it is that project's cost; from anywhere else you pick a project or leave it
 * as a business expense. A receipt can be attached; it is stored privately with the project's documents.
 * Render it only while open: it starts from scratch every time.
 */
export function ExpenseDialog({ open, onClose, projectId: fixed, expense }: { open: boolean; onClose: () => void; projectId?: string; expense?: Expense | null }) {
  const qc = useQueryClient();
  const me = useMe();
  const editing = !!expense;
  const projects = useQuery({ queryKey: ['projects', 'for-expense'], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { pageSize: 50 } }), enabled: open && !fixed });
  const live = (projects.data?.items ?? []).filter((p) => p.status !== 'CANCELLED');
  const blank = () => {
    let last: { currency?: string; category?: ExpenseCategory } = {}; try { last = JSON.parse(localStorage.getItem(LAST) ?? '{}'); } catch { /* unavailable */ }
    return { projectId: fixed ?? '', amount: '', currency: last.currency ?? me.workspace.defaultCurrency, date: today(), description: '', vendor: '', category: last.category ?? ('OTHER' as ExpenseCategory), billable: false };
  };
  // Mounted fresh each time it opens, so a new expense never shows the last one's values.
  const [f, setF] = useState(() => (expense ? { projectId: expense.project?.id ?? '', amount: expense.amount.decimal, currency: expense.amount.currency, date: expense.date, description: expense.description, vendor: expense.vendor ?? '', category: expense.category, billable: expense.billable } : blank()));
  const [file, setFile] = useState<File | null>(null);
  const projectId = fixed ?? f.projectId;
  const save = useMutation({
    mutationFn: async () => {
      let receiptDocumentId: string | undefined;
      if (file) {
        const form = new FormData();
        form.append('file', file); form.append('title', `Receipt: ${f.description}`.slice(0, 200)); form.append('category', 'FINANCE');
        if (projectId) { form.append('linkType', 'project'); form.append('linkId', projectId); }
        receiptDocumentId = (await upload<{ id: string }>('/documents', form)).id;
      }
      const body = { projectId: projectId || (editing ? null : undefined), amount: f.amount, currency: f.currency, date: f.date, description: f.description, vendor: f.vendor || (editing ? null : undefined), category: f.category, billable: !!projectId && f.billable, ...(receiptDocumentId ? { receiptDocumentId } : {}) };
      return editing ? api(`/expenses/${expense!.id}`, { method: 'PATCH', body }) : api('/expenses', { body });
    },
    onSuccess: () => {
      try { localStorage.setItem(LAST, JSON.stringify({ currency: f.currency, category: f.category })); } catch { /* unavailable */ }
      for (const k of ['expenses', 'profit', 'time', 'finance', 'dashboard', 'documents']) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
  });
  const valid = /^\d+(\.\d{1,3})?$/.test(f.amount) && Number(f.amount) > 0 && f.description.trim() !== '';
  return (
    <Dialog open={open} onClose={() => { save.reset(); onClose(); }} title={editing ? 'Edit expense' : 'Record an expense'}
      footer={<><Button onClick={() => { save.reset(); onClose(); }}>Cancel</Button><Button variant="primary" type="submit" form="expense-form" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save' : 'Record expense'}</Button></>}>
      <form id="expense-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (valid && !save.isPending) save.mutate(); }}>
        <div className="grid grid-cols-[minmax(0,1fr)_110px_150px] gap-3">
          <Field label="Amount">{(id) => <Input id={id} inputMode="decimal" autoFocus required value={f.amount} placeholder="1299.00" onChange={(e) => setF({ ...f, amount: e.target.value.trim() })} />}</Field>
          <Field label="Currency">{(id) => <Select id={id} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map(([c]) => <option key={c}>{c}</option>)}</Select>}</Field>
          <Field label="Date">{(id) => <Input id={id} type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        </div>
        <Field label="What was it for">{(id) => <Input id={id} required maxLength={300} value={f.description} placeholder="Stock photos for the homepage" onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Paid to (optional)">{(id) => <Input id={id} maxLength={200} value={f.vendor} placeholder="Shutterstock" onChange={(e) => setF({ ...f, vendor: e.target.value })} />}</Field>
          <Field label="Category">{(id) => <Select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>{(Object.keys(CATEGORIES) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}</Select>}</Field>
        </div>
        {!fixed && <Field label="Project" hint="A project's costs come out of its profit.">{(id, d) => <Select id={id} aria-describedby={d} value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}>
          <option value="">No project (a business expense)</option>{live.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.client.name}</option>)}</Select>}</Field>}
        {projectId && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-accent" checked={f.billable} onChange={(e) => setF({ ...f, billable: e.target.checked })} />
          <span><span className="font-medium">Bill this to the client</span><span className="block text-[13px] text-muted">It can go on the next invoice for this project, at cost.</span></span></label>}
        <Field label={expense?.receipt ? 'Replace receipt (optional)' : 'Receipt (optional)'} hint={expense?.receipt ? `Attached: ${expense.receipt.title}` : 'A photo or PDF. Kept private.'}>
          {(id, d) => <input id={id} aria-describedby={d} type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:h-9 file:rounded-control file:border-0 file:bg-paper-3 file:px-3 file:text-sm file:font-medium" />}
        </Field>
        <ErrorNote error={save.error} />
      </form>
    </Dialog>
  );
}
