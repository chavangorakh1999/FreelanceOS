import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createHarness, Harness, seedOtherWorkspace, setupOwner } from './harness';

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('expenses and project profit', () => {
  let h: Harness;
  let token: string;
  beforeAll(async () => { h = await createHarness(); });
  afterAll(() => h.close());
  beforeEach(async () => { await h.reset(); ({ token } = await setupOwner(h)); });
  const T = () => bearer(token);
  const post = (u: string, b: object = {}) => h.http().post(u).set(T()).send(b);
  const patch = (u: string, b: object = {}) => h.http().patch(u).set(T()).send(b);
  const get = (u: string) => h.http().get(u).set(T());

  const project = async () => {
    const c = (await post('/clients', { type: 'COMPANY', name: 'Acme' }).expect(201)).body;
    const p = (await post('/projects', { clientId: c.id, name: 'Site' }).expect(201)).body;
    return { c, p };
  };

  it('records project and business expenses, lists and totals them per currency, and validates them', async () => {
    const { p } = await project();
    const hosting = (await post('/expenses', { projectId: p.id, date: day(-3), amount: '1299', currency: 'INR', category: 'HOSTING', description: 'Server for staging', vendor: 'DigitalOcean', billable: true }).expect(201)).body;
    expect(hosting).toMatchObject({ amount: { amountMinor: '129900', currency: 'INR' }, category: 'HOSTING', billable: true, project: { id: p.id, name: 'Site', client: { name: 'Acme' } }, invoice: null });
    await post('/expenses', { date: day(-1), amount: '499.50', currency: 'INR', category: 'SOFTWARE', description: 'Figma' }).expect(201);
    await post('/expenses', { date: day(), amount: '20', currency: 'USD', description: 'Domain' }).expect(201);

    const all = (await get('/expenses').expect(200)).body;
    expect(all.total).toBe(3);
    expect(all.totals).toEqual(expect.arrayContaining([expect.objectContaining({ amountMinor: '179850', currency: 'INR' }), expect.objectContaining({ amountMinor: '2000', currency: 'USD' })]));
    expect((await get(`/expenses?projectId=${p.id}`).expect(200)).body.items.map((x: { id: string }) => x.id)).toEqual([hosting.id]);
    expect((await get('/expenses?project=none').expect(200)).body.total).toBe(2);
    expect((await get(`/expenses?from=${day(-2)}`).expect(200)).body.total).toBe(2);

    await post('/expenses', { date: day(), amount: '0', currency: 'INR', description: 'Nothing' }).expect(422);
    await post('/expenses', { date: day(), amount: '1.5', currency: 'JPY', description: 'Yen has no decimals' }).expect(422);
    await post('/expenses', { date: day(), amount: '-1', currency: 'INR', description: 'Negative' }).expect(400);
    expect((await post('/expenses', { date: day(), amount: '10', currency: 'INR', description: 'Overhead', billable: true }).expect(422)).body.error.code).toBe('NOT_BILLABLE');
    // Moving an expense off its project makes it non-billable.
    expect((await patch(`/expenses/${hosting.id}`, { projectId: null }).expect(200)).body).toMatchObject({ project: null, billable: false });
  });

  it('bills billable expenses at cost with the hours; billed expenses are locked until the draft is deleted or the invoice voided', async () => {
    const { p } = await project();
    await post(`/projects/${p.id}/time`, { date: day(), minutes: 120 }).expect(201);
    const x = (await post('/expenses', { projectId: p.id, date: day(-1), amount: '1299', currency: 'INR', description: 'Stock photos', vendor: 'Shutterstock', billable: true }).expect(201)).body;
    await post('/expenses', { projectId: p.id, date: day(), amount: '50', currency: 'USD', description: 'Font licence', billable: true }).expect(201); // other currency: stays out
    await post('/expenses', { projectId: p.id, date: day(), amount: '300', currency: 'INR', description: 'Coffee' }).expect(201); // not billable
    expect((await get(`/projects/${p.id}/time`).expect(200)).body.unbilledExpenses).toEqual(expect.arrayContaining([{ count: 1, total: { amount: '1299.00', currency: 'INR' } }]));

    const r = (await post(`/projects/${p.id}/time/bill`, { rate: '1000', currency: 'INR', includeExpenses: true }).expect(200)).body;
    expect(r).toMatchObject({ entries: 1, expenses: 1 });
    const inv = (await get(`/invoices/${r.invoiceId}`).expect(200)).body;
    expect(inv.lines.map((l: { description: string; unitRate: { decimal: string } }) => [l.description, l.unitRate.decimal])).toEqual([[expect.stringMatching(/^Other work/), '1000.00'], [`Stock photos (Shutterstock), ${day(-1)}`, '1299.00']]);
    expect(inv.notes).toMatch(/Includes 1 expense at cost/);

    expect((await patch(`/expenses/${x.id}`, { amount: '1' }).expect(409)).body.error.code).toBe('EXPENSE_BILLED');
    await h.http().delete(`/expenses/${x.id}`).set(T()).expect(409);
    await h.http().delete(`/invoices/${r.invoiceId}`).set(T()).expect(204);
    expect((await get(`/expenses?projectId=${p.id}&billing=unbilled`).expect(200)).body.total).toBe(2);

    // Expenses alone can be billed too.
    const only = (await post(`/projects/${p.id}/time/bill`, { rate: '1', currency: 'USD', includeExpenses: true, entryIds: [] }).expect(200)).body;
    expect(only).toMatchObject({ entries: 0, expenses: 1 });
    await post(`/invoices/${only.invoiceId}/issue`, {}).expect(200);
    await post(`/invoices/${only.invoiceId}/void`, { reason: 'Wrong' }).expect(204);
    expect((await get(`/expenses?projectId=${p.id}&billing=unbilled`).expect(200)).body.total).toBe(2); // both back: the photos and the font
    expect((await post(`/projects/${p.id}/time/bill`, { rate: '1', currency: 'EUR', includeExpenses: true, entryIds: [] }).expect(409)).body.error.code).toBe('NOTHING_TO_BILL');
  });

  it('works out profit: money received without the tax on it, minus expenses, and what each hour earned', async () => {
    const { c, p } = await project();
    await post(`/projects/${p.id}/time`, { date: day(), minutes: 600 }).expect(201); // 10 hours
    const inv = (await post('/invoices', { clientId: c.id, projectId: p.id, currency: 'INR', lines: [{ description: 'Build', quantity: '1', unitRate: '100000', taxBps: 1800 }] }).expect(201)).body;
    await post(`/invoices/${inv.id}/issue`, {}).expect(200);
    // Half the invoice paid: ₹59,000 of ₹1,18,000, of which ₹50,000 is income and ₹9,000 is GST.
    await post('/payments', { clientId: c.id, amount: '59000', currency: 'INR', receivedAt: day(), method: 'BANK_TRANSFER', allocations: [{ invoiceId: inv.id, amount: '59000' }] }).expect(201);
    await post('/expenses', { projectId: p.id, date: day(), amount: '8000', currency: 'INR', category: 'CONTRACTOR', description: 'Illustrations' }).expect(201);
    await post('/expenses', { projectId: p.id, date: day(), amount: '2000', currency: 'INR', description: 'Photos', billable: true }).expect(201);

    const r = (await get(`/projects/${p.id}/profit`).expect(200)).body;
    expect(r.minutes).toBe(600);
    expect(r.currencies).toEqual([{
      currency: 'INR', invoiced: expect.objectContaining({ decimal: '100000.00' }), received: expect.objectContaining({ decimal: '50000.00' }),
      expenses: expect.objectContaining({ decimal: '10000.00' }), profit: expect.objectContaining({ decimal: '40000.00' }),
      unbilledExpenses: expect.objectContaining({ decimal: '2000.00' }), perHour: expect.objectContaining({ decimal: '4000.00' }),
    }]);
    const fin = (await get('/finance/overview').expect(200)).body;
    expect(fin.currencies[0].expenses.decimal).toBe('10000.00');
  });

  it('keeps expenses inside their workspace, in the API and in the database', async () => {
    const { p } = await project();
    const x = (await post('/expenses', { projectId: p.id, date: day(), amount: '10', currency: 'INR', description: 'Mine' }).expect(201)).body;
    const { token: t2, workspaceId: w2 } = await seedOtherWorkspace(h) as unknown as { token: string; workspaceId: string };
    const O = bearer(t2);
    expect((await h.http().get('/expenses').set(O).expect(200)).body.total).toBe(0);
    await h.http().patch(`/expenses/${x.id}`).set(O).send({ amount: '1' }).expect(404);
    await h.http().delete(`/expenses/${x.id}`).set(O).expect(404);
    await h.http().post('/expenses').set(O).send({ projectId: p.id, date: day(), amount: '1', currency: 'INR', description: 'x' }).expect(404);
    await h.http().get(`/projects/${p.id}/profit`).set(O).expect(404);
    const other = await h.prisma.workspace.findFirstOrThrow({ where: { name: 'Other Co' } });
    const someone = await h.prisma.user.findFirstOrThrow({ where: { email: 'other@example.com' } });
    await expect(h.prisma.expense.create({ data: { workspaceId: w2 ?? other.id, projectId: p.id, date: new Date(), amountMinor: 1n, currency: 'INR', description: 'x', createdById: someone.id } })).rejects.toThrow(/same workspace/);
    await expect(h.prisma.expense.update({ where: { id: x.id }, data: { amountMinor: 0n } })).rejects.toThrow(/expense_amount_positive/);
  });
});
