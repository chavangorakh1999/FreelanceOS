import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { delivery } from './delivery-helpers';
import { bearer, createHarness, Harness, seedOtherWorkspace, setupOwner } from './harness';
import { portalKit } from './portal-helpers';

const future = (days = 30) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const CONTENT = (over: object = {}) => ({
  pricingModel: 'FIXED', currency: 'INR', validUntil: future(), summary: 'Rebuild of the billing portal.',
  sections: [{ kind: 'SCOPE', title: 'Scope', body: 'Payment gateway integration.' }],
  lineItems: [
    { description: 'Design and build', quantity: '1', unitRate: '100000.01', taxBps: 1800 },
    { description: 'Training', quantity: '1', unitRate: '9999.99', taxBps: 0 },
  ],
  paymentTerms: [
    { label: 'On acceptance', kind: 'UPFRONT', percentageBps: 2000 },
    { label: 'On delivery', kind: 'MILESTONE', percentageBps: 6000 },
    { label: 'On completion', kind: 'ON_COMPLETION', percentageBps: 2000 },
  ],
  ...over,
});
const minor = (m: { amountMinor: string }) => BigInt(m.amountMinor);

describe('billing schedule: agreed payments become draft invoices', () => {
  let h: Harness;
  let token: string;
  let d: ReturnType<typeof delivery>;
  beforeAll(async () => { h = await createHarness(); });
  afterAll(() => h.close());
  beforeEach(async () => { await h.reset(); ({ token } = await setupOwner(h)); d = delivery(h, token); });

  const proposal = async (clientId: string, content = CONTENT(), projectId?: string, share = true) => {
    const p = (await d.post('/proposals', { clientId, title: 'Billing portal rebuild', ...(projectId ? { projectId } : {}) }).expect(201)).body as { id: string; number: string };
    await d.put(`/proposals/${p.id}/versions/1`, content).expect(200);
    if (share) await d.post(`/proposals/${p.id}/versions/1/share`).expect(200);
    return p;
  };
  const accept = (id: string) => d.post(`/proposals/${id}/versions/1/decision`, { decision: 'ACCEPTED', channel: 'EMAIL' }).expect(201);
  const drafts = async () => (await h.prisma.invoice.findMany({ where: { status: { not: 'VOID' } }, orderBy: { createdAt: 'asc' }, include: { lines: true } }));

  it('splits an accepted proposal into one draft per payment term that adds up to the proposal', async () => {
    const clientId = await d.makeClient();
    const p = await proposal(clientId);
    expect(await drafts()).toHaveLength(0);
    await accept(p.id);
    const inv = await drafts();
    expect(inv).toHaveLength(3);
    expect(inv.every((i) => i.status === 'DRAFT' && i.clientId === clientId && i.paymentTermId)).toBe(true);
    // 20/60/20 of each line, each line keeps its tax rate; the last payment takes the rounding remainder.
    const sum = inv.reduce((s, i) => s + i.subtotalMinor, 0n);
    expect(sum).toBe(10_000_001n + 999_999n);
    expect(inv[1]!.subtotalMinor).toBe((10_000_001n * 6000n) / 10000n + (999_999n * 6000n) / 10000n);
    expect(inv[0]!.lines.map((l) => l.taxBps)).toEqual([1800, 0]);
    expect(inv[0]!.lines[0]!.description).toBe('Design and build (On acceptance, 20%)');
    expect(inv[2]!.notes).toBe(`Payment 3 of 3 for ${p.number} (Billing portal rebuild): On completion.`);
    const one = (await d.get(`/invoices/${inv[1]!.id}`).expect(200)).body;
    expect(one.scheduledFrom).toEqual({ proposal: { id: p.id, number: p.number }, label: 'On delivery', share: '60%' });
    // A second acceptance path never doubles them (the proposal is now closed).
    await d.post(`/proposals/${p.id}/versions/1/decision`, { decision: 'ACCEPTED', channel: 'EMAIL' }).expect(409);
    expect(await drafts()).toHaveLength(3);
  });

  it('a milestone proposal priced by phase gives one invoice per milestone, each a single line for that payment', async () => {
    const clientId = await d.makeClient();
    const p = await proposal(clientId, CONTENT({
      pricingModel: 'MILESTONE',
      lineItems: [
        { description: 'Planning and design', quantity: '1', unitLabel: 'phase', unitRate: '30000', taxBps: 1800 },
        { description: 'Website', quantity: '1', unitLabel: 'phase', unitRate: '50000', taxBps: 1800 },
        { description: 'Launch', quantity: '1', unitLabel: 'phase', unitRate: '20000', taxBps: 1800 },
      ],
      paymentTerms: [
        { label: 'Deposit to start', kind: 'UPFRONT', percentageBps: 2000 },
        { label: 'Design approved', kind: 'MILESTONE', percentageBps: 2400 },
        { label: 'Website delivered', kind: 'MILESTONE', percentageBps: 4000 },
        { label: 'Launch', kind: 'ON_COMPLETION', percentageBps: 1600 },
      ],
    }));
    await accept(p.id);
    const inv = await drafts();
    expect(inv).toHaveLength(4); // one per payment milestone
    expect(inv.map((i) => i.lines.length)).toEqual([1, 1, 1, 1]);
    expect(inv[2]!.lines[0]!.description).toBe(`Website delivered: 40% of ${p.number}, Billing portal rebuild`);
    expect(inv.map((i) => i.subtotalMinor)).toEqual([2_000_000n, 2_400_000n, 4_000_000n, 1_600_000n]);
  });

  it('drafts nothing for terms without an amount, and lists them as billed from time', async () => {
    const clientId = await d.makeClient();
    const project = await d.makeProject(clientId);
    const p = await proposal(clientId, CONTENT({ pricingModel: 'HOURLY', paymentTerms: [{ label: 'Monthly in arrears', kind: 'NET_DAYS', dueInDays: 30 }] }), project.id);
    await accept(p.id);
    expect(await drafts()).toHaveLength(0);
    const rows = (await d.get(`/projects/${project.id}/billing-schedule`).expect(200)).body.rows;
    expect(rows).toEqual([expect.objectContaining({ label: 'Monthly in arrears', billedFromTime: true, invoice: null })]);
  });

  it('a client accepting in the portal gets the same drafts, recorded against the proposal author', async () => {
    const k = portalKit(h, token);
    const c = await k.client();
    const p = await proposal(c.clientId);
    const t = (await k.onboard(c)).token;
    await k.ppost(t, `/portal/proposals/${p.id}/decision`, { versionNumber: 1, decision: 'ACCEPTED' }).expect(200);
    const inv = await drafts();
    const author = (await h.prisma.proposal.findUniqueOrThrow({ where: { id: p.id } })).createdById;
    expect(inv).toHaveLength(3);
    expect(inv.every((i) => i.createdById === author && i.status === 'DRAFT')).toBe(true);
    // Drafts are never shown to the client until released.
    expect((await k.pget(t, '/portal/invoices').expect(200)).body).toEqual([]);
  });

  it('shows the schedule on the project, releases a draft, and drafts a deleted one again exactly once', async () => {
    const clientId = await d.makeClient();
    const project = await d.makeProject(clientId);
    const p = await proposal(clientId, CONTENT(), project.id);
    await accept(p.id);
    const sched = async () => (await d.get(`/projects/${project.id}/billing-schedule`).expect(200)).body.rows as Array<{ termId: string; label: string; share: string; invoice: { id: string; status: string; shared: boolean } | null; beforeTax: { amountMinor: string } }>;
    let rows = await sched();
    expect(rows.map((r) => [r.label, r.share, r.invoice?.status])).toEqual([['On acceptance', '20%', 'DRAFT'], ['On delivery', '60%', 'DRAFT'], ['On completion', '20%', 'DRAFT']]);
    expect((await drafts()).every((i) => i.projectId === project.id)).toBe(true);

    // Release the first: issue and share.
    await d.post(`/invoices/${rows[0]!.invoice!.id}/issue`, {}).expect(200);
    await d.post(`/invoices/${rows[0]!.invoice!.id}/share`).expect(204);
    rows = await sched();
    expect(rows[0]!.invoice).toMatchObject({ status: 'ISSUED', shared: true });

    // Delete the third draft; the schedule shows it as not drafted, and it can be drafted again once.
    await h.http().delete(`/invoices/${rows[2]!.invoice!.id}`).set(bearer(token)).expect(204);
    rows = await sched();
    expect(rows[2]!.invoice).toBeNull();
    const again = (await d.post(`/projects/${project.id}/billing-schedule/draft`, { termId: rows[2]!.termId }).expect(201)).body;
    expect((await sched())[2]!.invoice!.id).toBe(again.invoiceId);
    expect((await d.post(`/projects/${project.id}/billing-schedule/draft`, { termId: rows[2]!.termId }).expect(409)).body.error.code).toBe('ALREADY_SCHEDULED');
    // The database refuses a second live invoice for one payment term, whatever the code path.
    const src = await h.prisma.invoice.findUniqueOrThrow({ where: { id: again.invoiceId } });
    await expect(h.prisma.invoice.create({ data: { workspaceId: src.workspaceId, clientId, createdById: src.createdById, currency: 'INR', paymentTermId: src.paymentTermId, issueDate: new Date(), dueDate: new Date() } as never })).rejects.toThrow();
  });

  it('an approved change request with a cost becomes one draft on the schedule', async () => {
    const proj = await d.baselineProject();
    const cr = (await d.post(`/projects/${proj.id}/change-requests`, { title: 'Add refund workflow', description: 'Refunds from the portal.', reason: 'Compliance', requestedBy: 'CLIENT', requesterName: 'Priya Menon' }).expect(201)).body;
    await d.post(`/change-requests/${cr.id}/assessment`, d.assessment({ costDelta: '30000.00' })).expect(201);
    await d.post(`/change-requests/${cr.id}/decisions`, { party: 'FREELANCER', decision: 'APPROVED', channel: 'EMAIL' }).expect(201);
    expect(await drafts()).toHaveLength(0);
    await d.post(`/change-requests/${cr.id}/decisions`, { party: 'CLIENT', decision: 'APPROVED', channel: 'EMAIL' }).expect(201);
    const inv = await drafts();
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ status: 'DRAFT', changeRequestId: cr.id, projectId: proj.id, subtotalMinor: 3_000_000n });
    const rows = (await d.get(`/projects/${proj.id}/billing-schedule`).expect(200)).body.rows;
    expect(rows).toEqual([expect.objectContaining({ key: `change:${cr.id}`, source: { type: 'change', id: cr.id, label: cr.number }, invoice: expect.objectContaining({ id: inv[0]!.id, status: 'DRAFT' }) })]);
    expect((await d.post(`/projects/${proj.id}/billing-schedule/draft`, { changeRequestId: cr.id }).expect(409)).body.error.code).toBe('ALREADY_SCHEDULED');
  });

  it('a project started later from the accepted proposal picks up its drafts', async () => {
    const clientId = await d.makeClient();
    const p = await proposal(clientId);
    await accept(p.id);
    expect((await drafts()).every((i) => i.projectId === null)).toBe(true);
    const project = (await d.post('/projects', { clientId, proposalId: p.id, name: 'From proposal' }).expect(201)).body;
    expect((await drafts()).every((i) => i.projectId === project.id)).toBe(true);
    expect((await d.get(`/projects/${project.id}/billing-schedule`).expect(200)).body.rows).toHaveLength(3);
  });

  it('keeps the schedule inside the workspace', async () => {
    const clientId = await d.makeClient();
    const project = await d.makeProject(clientId);
    const p = await proposal(clientId, CONTENT(), project.id);
    await accept(p.id);
    const term = (await drafts())[0]!.paymentTermId!;
    const other = await seedOtherWorkspace(h);
    await h.http().get(`/projects/${project.id}/billing-schedule`).set(bearer(other.token)).expect(404);
    await h.http().post(`/projects/${project.id}/billing-schedule/draft`).set(bearer(other.token)).send({ termId: term }).expect(404);
  });
});
