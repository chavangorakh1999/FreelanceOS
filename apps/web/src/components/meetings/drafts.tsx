'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardCopy, Calculator, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  breakdownToEstimateLines, ESTIMATE_CATALOG, MEETING_GROUPS, EstimateGroup, MeetingBreakdown, MeetingRequirements, requirementsMarkdown,
} from '@freelanceos/shared';
import { PdfPreviewButton } from '@/components/pdf-preview';
import { Badge, Button, Card, CardHead, Dialog, ErrorNote, Input, PillTabs, Select, Spinner, Textarea } from '@/components/ui';
import { api, fetchFile, MeetingDetail, MeetingDraftKind, MeetingNote } from '@/lib/api';
import { readEstimator, writeEstimator } from '@/lib/estimator-store';
import { clock } from './transcript';

const KINDS: { key: MeetingDraftKind; label: string; blurb: string }[] = [
  { key: 'REQUIREMENTS', label: 'Requirements', blurb: 'What the client asked for, as a requirements document you can send back to confirm: goals, must/should/could requirements, decisions, open questions and next steps. Every requirement links to the words it came from.' },
  { key: 'PROPOSAL_BREAKDOWN', label: 'Proposal breakdown', blurb: 'The work broken into lines for the pricing calculator, with catalogue hours where an item fits, a suggested way to charge, and the assumptions and questions to settle before you quote.' },
];

/** AI drafts written from the transcript. They are starting points: read, correct and only then send anything. */
export function DraftsCard({ m, ai, onSeek }: { m: MeetingDetail; ai: boolean; onSeek: (sec: number) => void }) {
  const [tab, setTab] = useState<MeetingDraftKind>('REQUIREMENTS');
  const qc = useQueryClient();
  const draft = useMutation({
    mutationFn: (k: MeetingDraftKind) => api<MeetingDetail>(`/meetings/${m.id}/drafts/${k}`, { method: 'POST' }),
    onSuccess: (d) => qc.setQueryData(['meeting', m.id], d),
  });
  const note = m.notes.find((n) => n.kind === tab);
  const info = KINDS.find((k) => k.key === tab)!;
  const canDraft = ai && m.status === 'READY';
  const start = () => { draft.reset(); draft.mutate(tab); };

  return (
    <Card className="py-6" aria-labelledby="dr-h">
      <div className="px-6">
        <CardHead id="dr-h" icon={<Sparkles size={18} />} title="AI drafts" />
        <PillTabs label="Drafts" className="mt-3" value={tab} onChange={setTab}
          tabs={KINDS.map((k) => ({ key: k.key, label: k.label, badge: draftBadge(m.notes.find((n) => n.kind === k.key)) }))} />
      </div>
      <div className="mt-4 border-t border-line px-6 pt-4">
        <ErrorNote error={draft.error} />
        {!ai && <p className="mb-3 rounded-[14px] bg-amber-50 px-3.5 py-2.5 text-sm text-amber-ink">AI drafting isn’t set up on this server. An admin can turn it on with an Anthropic API key (ANTHROPIC_API_KEY).</p>}
        {!note ? (
          <div className="grid gap-3 py-2">
            <p className="text-sm text-ink-2">{info.blurb}</p>
            <div><Button variant="primary" disabled={!canDraft || draft.isPending} onClick={start}><Sparkles size={16} aria-hidden="true" />{draft.isPending ? 'Starting…' : 'Draft with AI'}</Button></div>
            {ai && m.status !== 'READY' && <p className="text-[13px] text-muted">You can draft once the transcript is ready.</p>}
          </div>
        ) : note.status === 'GENERATING' ? (
          <div className="grid justify-items-start gap-2 py-4" role="status"><Spinner label={`Drafting the ${info.label.toLowerCase()}`} /><p className="text-sm text-ink-2">Drafting the {info.label.toLowerCase()}. This usually takes under a minute; you can leave this page.</p></div>
        ) : note.status === 'FAILED' ? (
          <div className="grid gap-3 py-2">
            <p className="rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-sm text-danger" role="alert">{note.error ?? 'The draft could not be written.'}</p>
            <div><Button variant="primary" disabled={!canDraft || draft.isPending} onClick={start}><RotateCcw size={16} aria-hidden="true" />Try again</Button></div>
          </div>
        ) : tab === 'REQUIREMENTS'
          ? <Requirements m={m} note={note} onSeek={onSeek} onRedraft={canDraft ? start : undefined} />
          : <Breakdown m={m} note={note} onRedraft={canDraft ? start : undefined} />}
      </div>
    </Card>
  );
}

const draftBadge = (n?: MeetingNote) => (n?.status === 'GENERATING' ? <Badge tone="info">Drafting</Badge> : n?.status === 'FAILED' ? <Badge tone="danger">Failed</Badge> : n?.status === 'READY' ? <Badge tone="success">{n.edited ? 'Edited' : 'Ready'}</Badge> : null);

function useSave(m: MeetingDetail, kind: MeetingDraftKind, onDone: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: unknown) => api<MeetingDetail>(`/meetings/${m.id}/drafts/${kind}`, { method: 'PUT', body: { content } }),
    onSuccess: (d) => { qc.setQueryData(['meeting', m.id], d); onDone(); },
  });
}

/** Footer line shared by both drafts: who wrote it, and redrafting (which replaces your edits, so it asks first). */
function DraftMeta({ note, onRedraft }: { note: MeetingNote; onRedraft?: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-[13px] text-muted">
      <span>{note.edited ? 'Drafted by AI, edited by you.' : 'Drafted by AI from the transcript. Check it before you send anything.'}</span>
      {onRedraft && <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => (note.edited ? setAsking(true) : onRedraft())}><RotateCcw size={13} aria-hidden="true" />Draft again</button>}
      <Dialog open={asking} onClose={() => setAsking(false)} title="Draft again?"
        footer={<><Button onClick={() => setAsking(false)}>Keep my edits</Button><Button variant="primary" onClick={() => { setAsking(false); onRedraft?.(); }}>Replace with a new draft</Button></>}>
        <p className="text-sm text-ink-2">A new draft replaces this one, including the changes you made.</p>
      </Dialog>
    </div>
  );
}

const Quote = ({ q, at, onSeek }: { q: string; at: number | null; onSeek: (s: number) => void }) => (!q ? null : (
  <p className="mt-1 text-[13px] text-muted">
    “{q}”{at != null && <> <button type="button" className="font-mono text-[12px] tabular-nums text-accent hover:underline" onClick={() => onSeek(at)} aria-label={`Go to ${clock(at)} in the transcript`}>{clock(at)}</button></>}
  </p>
));

const Section = ({ title, items }: { title: string; items: string[] }) => (!items.length ? null : (
  <section className="mt-5"><h3 className="text-sm font-semibold">{title}</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
));

const PRIORITY = { must: 'Must have', should: 'Should have', could: 'Could have' } as const;

function Requirements({ m, note, onSeek, onRedraft }: { m: MeetingDetail; note: MeetingNote; onSeek: (s: number) => void; onRedraft?: () => void }) {
  const r = note.content as MeetingRequirements;
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(requirementsMarkdown(r)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" />Edit</Button>
        <PdfPreviewButton title="Requirements" load={() => fetchFile(`/meetings/${m.id}/requirements.pdf`, 'requirements.pdf')} note="Edit the draft first if anything is wrong; the PDF uses the saved version." />
        <Button onClick={copy}><ClipboardCopy size={15} aria-hidden="true" />{copied ? 'Copied' : 'Copy as Markdown'}</Button>
      </div>
      <h2 className="mt-5 text-lg font-semibold">{r.title}</h2>
      <p className="mt-2 text-sm text-ink-2">{r.summary}</p>
      <Section title="Goals" items={r.goals} />
      {(['must', 'should', 'could'] as const).map((p) => {
        const rows = r.requirements.filter((x) => x.priority === p);
        return rows.length ? (
          <section key={p} className="mt-5"><h3 className="text-sm font-semibold">{PRIORITY[p]} <span className="font-normal text-muted">({rows.length})</span></h3>
            <ul className="mt-2 grid gap-3">{rows.map((x, i) => (
              <li key={i} className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-sm"><span className="font-medium">{x.area}:</span> {x.text}<Quote q={x.quote} at={x.at} onSeek={onSeek} /></li>))}</ul>
          </section>) : null;
      })}
      {r.nonFunctional.length > 0 && (
        <section className="mt-5"><h3 className="text-sm font-semibold">Quality and constraints</h3>
          <ul className="mt-2 grid gap-2">{r.nonFunctional.map((x, i) => <li key={i} className="text-sm text-ink-2">{x.text}<Quote q={x.quote} at={x.at} onSeek={onSeek} /></li>)}</ul></section>)}
      <Section title="Out of scope" items={r.outOfScope} />
      <Section title="Decisions" items={r.decisions} />
      <Section title="Open questions" items={r.openQuestions} />
      <Section title="Next steps" items={r.actionItems.map((a) => [a.task, a.owner, a.due && `by ${a.due}`].filter(Boolean).join(' · '))} />
      <Section title="Risks" items={r.risks} />
      <Section title="Budget and timeline" items={[r.budget && `Budget: ${r.budget}`, r.timeline && `Timeline: ${r.timeline}`].filter((x): x is string => !!x)} />
      {r.people.length > 0 && <Section title="People" items={r.people.map((p) => `${p.name}${p.role ? `, ${p.role}` : ''}`)} />}
      <DraftMeta note={note} onRedraft={onRedraft} />
      {editing && <EditRequirements m={m} r={r} onClose={() => setEditing(false)} />}
    </div>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function EditRequirements({ m, r, onClose }: { m: MeetingDetail; r: MeetingRequirements; onClose: () => void }) {
  const [d, setD] = useState({
    ...r, goalsT: r.goals.join('\n'), outT: r.outOfScope.join('\n'), decT: r.decisions.join('\n'), qT: r.openQuestions.join('\n'), riskT: r.risks.join('\n'),
    nfT: r.nonFunctional.map((x) => x.text).join('\n'),
  });
  const save = useSave(m, 'REQUIREMENTS', onClose);
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const setReq = (i: number, p: Partial<MeetingRequirements['requirements'][number]>) => set({ requirements: d.requirements.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const submit = () => {
    const nf = lines(d.nfT).map((text) => r.nonFunctional.find((x) => x.text === text) ?? { text, quote: '', at: null });
    const content: MeetingRequirements = {
      title: d.title.trim() || r.title, summary: d.summary, goals: lines(d.goalsT), people: r.people,
      requirements: d.requirements.filter((x) => x.text.trim()), nonFunctional: nf, outOfScope: lines(d.outT), decisions: lines(d.decT),
      openQuestions: lines(d.qT), actionItems: r.actionItems, risks: lines(d.riskT), budget: d.budget?.trim() || null, timeline: d.timeline?.trim() || null,
    };
    save.mutate(content);
  };
  const area = (label: string, k: 'goalsT' | 'outT' | 'decT' | 'qT' | 'riskT' | 'nfT') => (
    <label className="grid gap-1 text-sm font-medium">{label} <span className="text-[12px] font-normal text-muted">One per line.</span>
      <Textarea rows={3} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>
  );
  return (
    <Dialog open wide="xl" onClose={onClose} title="Edit requirements"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Saving…' : 'Save'}</Button></>}>
      <div className="grid gap-4">
        <ErrorNote error={save.error} />
        <label className="grid gap-1 text-sm font-medium">Title<Input value={d.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Summary<Textarea rows={4} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></label>
        {area('Goals', 'goalsT')}
        <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Requirements</legend>
          {d.requirements.map((x, i) => (
            <div key={i} className="grid gap-2 rounded-[14px] bg-sunken p-3 sm:grid-cols-[150px_1fr_130px_auto]">
              <Input aria-label={`Area ${i + 1}`} value={x.area} onChange={(e) => setReq(i, { area: e.target.value })} placeholder="Area" />
              <Input aria-label={`Requirement ${i + 1}`} value={x.text} onChange={(e) => setReq(i, { text: e.target.value })} placeholder="What it must do" />
              <Select aria-label={`Priority ${i + 1}`} value={x.priority} onChange={(e) => setReq(i, { priority: e.target.value as 'must' })}>
                <option value="must">Must</option><option value="should">Should</option><option value="could">Could</option></Select>
              <Button aria-label={`Remove requirement ${i + 1}`} onClick={() => set({ requirements: d.requirements.filter((_, j) => j !== i) })}><Trash2 size={15} aria-hidden="true" /></Button>
            </div>))}
          <div><Button onClick={() => set({ requirements: [...d.requirements, { area: '', text: '', priority: 'should', quote: '', at: null }] })}><Plus size={15} aria-hidden="true" />Add a requirement</Button></div>
        </fieldset>
        {area('Quality and constraints', 'nfT')}
        {area('Out of scope', 'outT')}
        {area('Decisions', 'decT')}
        {area('Open questions', 'qT')}
        {area('Risks', 'riskT')}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">Budget<Input value={d.budget ?? ''} onChange={(e) => set({ budget: e.target.value })} /></label>
          <label className="grid gap-1 text-sm font-medium">Timeline<Input value={d.timeline ?? ''} onChange={(e) => set({ timeline: e.target.value })} /></label>
        </div>
      </div>
    </Dialog>
  );
}

const CATALOG = new Map(ESTIMATE_CATALOG.map((i) => [i.id, i]));
const PRICING = { MILESTONE: 'By milestone', FIXED: 'Fixed price', HOURLY: 'Hourly' } as const;
const PLAN = { MILESTONE: 'milestone', FIXED: 'deposit', HOURLY: 'hourly' } as const;
const hoursOf = (i: MeetingBreakdown['items'][number]) => i.hoursEach ?? CATALOG.get(i.catalogId ?? '')?.likely ?? 0;

function Breakdown({ m, note, onRedraft }: { m: MeetingDetail; note: MeetingNote; onRedraft?: () => void }) {
  const b = note.content as MeetingBreakdown;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [failed, setFailed] = useState(false);
  const total = b.items.reduce((s, i) => s + hoursOf(i) * Math.max(1, i.qty), 0);
  const open = () => {
    const lines = breakdownToEstimateLines(b).map((l) => ({ key: Math.random().toString(36).slice(2), itemId: l.itemId, name: l.name, qty: l.qty, group: l.group, hours: l.hoursEach != null ? String(l.hoursEach) : undefined }));
    if (!writeEstimator({ lines, mobile: b.mobile, plan: PLAN[b.pricingSuggestion] })) { setFailed(true); return; }
    router.push(m.project ? `/estimator?projectId=${m.project.id}` : '/estimator');
  };
  const tryOpen = () => ((readEstimator().lines?.length ?? 0) > 0 ? setReplacing(true) : open());
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={tryOpen}><Calculator size={16} aria-hidden="true" />Open in pricing calculator</Button>
        <Button onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" />Edit</Button>
      </div>
      {failed && <p className="mt-3 text-sm text-danger" role="alert">This browser blocked saving to the calculator. Allow site storage and try again.</p>}
      <p className="mt-5 text-sm text-ink-2">{b.summary}</p>
      <p className="mt-3 text-sm"><span className="font-medium">Suggested pricing: {PRICING[b.pricingSuggestion]}.</span> <span className="text-ink-2">{b.pricingReason}</span></p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead><tr className="text-left text-[12px] uppercase tracking-wide text-muted"><th className="py-2 pr-3 font-medium">Item</th><th className="py-2 pr-3 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Hours</th></tr></thead>
          <tbody>{b.items.map((i, n) => (
            <tr key={n} className="border-t border-line align-top">
              <td className="py-2.5 pr-3"><span className="font-medium">{i.name}</span>{!i.catalogId && <span className="ml-2"><Badge>Custom</Badge></span>}
                <p className="mt-0.5 text-[13px] text-muted">{i.group}{i.why && <> · {i.why}</>}</p></td>
              <td className="py-2.5 pr-3 text-right tabular-nums">{i.qty}</td>
              <td className="py-2.5 text-right tabular-nums">{Math.round(hoursOf(i) * Math.max(1, i.qty) * 10) / 10}{i.hoursEach == null && i.catalogId && <span className="sr-only"> (catalogue estimate)</span>}</td>
            </tr>))}
          </tbody>
          <tfoot><tr className="border-t border-line font-medium"><td className="py-2.5" colSpan={2}>Build hours, before QA, project management and contingency</td><td className="py-2.5 text-right tabular-nums">{Math.round(total * 10) / 10}</td></tr></tfoot>
        </table>
      </div>
      <p className="mt-2 text-[13px] text-muted">The calculator adds QA, project management and contingency, applies your rate and builds the payment plan.</p>
      <Section title="Assumptions" items={b.assumptions} />
      <Section title="Not included" items={b.exclusions} />
      <Section title="Ask the client before quoting" items={b.questions} />
      <DraftMeta note={note} onRedraft={onRedraft} />
      <Dialog open={replacing} onClose={() => setReplacing(false)} title="Replace the calculator’s lines?"
        footer={<><Button onClick={() => setReplacing(false)}>Cancel</Button><Button variant="primary" onClick={() => { setReplacing(false); open(); }}>Replace and open</Button></>}>
        <p className="text-sm text-ink-2">The pricing calculator already has an estimate in it. Its lines and payment plan will be replaced with this breakdown. Your rate, currency and overheads stay as they are.</p>
      </Dialog>
      {editing && <EditBreakdown m={m} b={b} onClose={() => setEditing(false)} />}
    </div>
  );
}

type Row = MeetingBreakdown['items'][number] & { hoursT: string; qtyT: string };

function EditBreakdown({ m, b, onClose }: { m: MeetingDetail; b: MeetingBreakdown; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => b.items.map((i) => ({ ...i, hoursT: i.hoursEach == null ? '' : String(i.hoursEach), qtyT: String(i.qty) })));
  const [pricing, setPricing] = useState(b.pricingSuggestion);
  const save = useSave(m, 'PROPOSAL_BREAKDOWN', onClose);
  const setRow = (n: number, p: Partial<Row>) => setRows((r) => r.map((x, j) => (j === n ? { ...x, ...p } : x)));
  const submit = () => save.mutate({
    ...b, pricingSuggestion: pricing,
    items: rows.filter((r) => r.name.trim()).map(({ hoursT, qtyT, ...r }) => ({
      ...r, name: r.name.trim(), qty: Math.max(1, Math.round(Number(qtyT) || 1)),
      hoursEach: hoursT.trim() === '' || !(Number(hoursT) >= 0) ? (r.catalogId ? null : 0) : Number(hoursT),
    })),
  } satisfies MeetingBreakdown);
  return (
    <Dialog open wide="xl" onClose={onClose} title="Edit breakdown"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Saving…' : 'Save'}</Button></>}>
      <div className="grid gap-3">
        <ErrorNote error={save.error} />
        <label className="grid max-w-xs gap-1 text-sm font-medium">Suggested pricing
          <Select value={pricing} onChange={(e) => setPricing(e.target.value as typeof pricing)}>{Object.entries(PRICING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
        <p className="text-[13px] text-muted">Leave hours empty on a catalogue item to use its researched estimate.</p>
        {rows.map((r, n) => (
          <div key={n} className="grid gap-2 rounded-[14px] bg-sunken p-3 sm:grid-cols-[1fr_180px_80px_100px_auto]">
            <Input aria-label={`Item ${n + 1}`} value={r.name} onChange={(e) => setRow(n, { name: e.target.value })} placeholder="What it is" />
            <Select aria-label={`Group ${n + 1}`} value={r.group} disabled={!!r.catalogId} onChange={(e) => setRow(n, { group: e.target.value as EstimateGroup })}>{MEETING_GROUPS.map((g) => <option key={g}>{g}</option>)}</Select>
            <Input aria-label={`Quantity ${n + 1}`} inputMode="numeric" value={r.qtyT} onChange={(e) => setRow(n, { qtyT: e.target.value })} />
            <Input aria-label={`Hours each ${n + 1}`} inputMode="decimal" value={r.hoursT} placeholder={r.catalogId ? String(CATALOG.get(r.catalogId)?.likely ?? '') : '0'} onChange={(e) => setRow(n, { hoursT: e.target.value })} />
            <Button aria-label={`Remove item ${n + 1}`} onClick={() => setRows((x) => x.filter((_, j) => j !== n))}><Trash2 size={15} aria-hidden="true" /></Button>
          </div>))}
        <div><Button onClick={() => setRows((x) => [...x, { catalogId: null, name: '', group: 'Web app', qty: 1, hoursEach: null, why: '', quote: '', hoursT: '', qtyT: '1' }])}><Plus size={15} aria-hidden="true" />Add a line</Button></div>
      </div>
    </Dialog>
  );
}
