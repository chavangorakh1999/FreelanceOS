import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createHarness, Harness, seedOtherWorkspace, setupOwner } from './harness';

const future = (d = 30) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const CONTENT = {
  pricingModel: 'MILESTONE', currency: 'INR', validUntil: future(), summary: 'Rebuild.',
  sections: [{ kind: 'SCOPE', title: 'Checkout', body: 'Cards and UPI.' }, { kind: 'DELIVERABLES', title: 'Admin', body: 'Order management.' }, { kind: 'TERMS', title: 'Terms', body: 'Standard.' }],
  lineItems: [{ description: 'Build', quantity: '90', unitLabel: 'hours', unitRate: '3500', taxBps: 1800 }],
  paymentTerms: [{ label: 'Deposit', kind: 'UPFRONT', percentageBps: 2000 }, { label: 'Launch', kind: 'ON_COMPLETION', percentageBps: 8000 }],
};

describe('everything after the lead lives in a project', () => {
  let h: Harness;
  let token: string;
  beforeAll(async () => { h = await createHarness(); });
  afterAll(() => h.close());
  beforeEach(async () => { await h.reset(); ({ token } = await setupOwner(h)); });
  const T = () => bearer(token);
  const post = (u: string, b: object = {}) => h.http().post(u).set(T()).send(b);
  const get = (u: string) => h.http().get(u).set(T());

  const leadToProject = async () => {
    const client = (await post('/clients', { type: 'COMPANY', name: 'Northwind Labs', primaryContact: { firstName: 'Priya', lastName: 'Menon', email: 'priya@nw.test' } }).expect(201)).body;
    const stages = (await get('/pipeline/stages').expect(200)).body as { id: string; kind: string }[];
    const lead = (await post('/engagements', { clientId: client.id, title: 'Store rebuild', stageId: stages[0]!.id, currency: 'INR' }).expect(201)).body;
    const project = (await post('/projects', { engagementId: lead.id }).expect(201)).body;
    return { client, lead, project };
  };

  it('creates a proposal inside a project with no client to pick; it inherits client and lead, and lists under the project', async () => {
    const { client, lead, project } = await leadToProject();
    const prop = (await post('/proposals', { projectId: project.id, title: 'Store rebuild' }).expect(201)).body;
    expect(prop).toMatchObject({ projectId: project.id, clientId: client.id, engagementId: lead.id });
    const listed = (await get(`/proposals?projectId=${project.id}`).expect(200)).body;
    expect(listed.items.map((x: { id: string }) => x.id)).toEqual([prop.id]);
    expect(listed.items[0].project).toMatchObject({ id: project.id, name: 'Store rebuild' });
    expect((await get(`/proposals/${prop.id}`).expect(200)).body.project).toMatchObject({ id: project.id });
  });

  it('a quick proposal from a lead is ready to send: its requirements become the scope, no template guidance to replace', async () => {
    const { lead, project } = await leadToProject();
    await post(`/engagements/${lead.id}/requirements`, { title: 'Online ordering with UPI', kind: 'REQUIREMENT' }).expect(201);
    await post(`/engagements/${lead.id}/requirements`, { title: 'Admin for the menu', kind: 'REQUIREMENT' }).expect(201);
    await post(`/engagements/${lead.id}/requirements`, { title: 'Owner prefers WhatsApp', kind: 'DISCOVERY_NOTE' }).expect(201);
    const prop = (await post('/proposals', { projectId: project.id, title: 'Store rebuild', quick: true }).expect(201)).body;
    const v = (await get(`/proposals/${prop.id}/versions/1`).expect(200)).body;
    expect(v.sections.map((x: { kind: string }) => x.kind)).toEqual(['INTRODUCTION', 'SCOPE', 'TERMS']);
    expect(v.sections[1].body).toBe('- Online ordering with UPI\n- Admin for the menu');
    expect(v.sections.map((x: { body: string }) => x.body).join(" ")).not.toMatch(/\[[^\]]+\]/);
    const refused = (await post(`/proposals/${prop.id}/versions/1/share`).expect(422)).body.error.details as string[];
    expect(refused).toEqual(expect.arrayContaining(['Add at least one pricing line']));
    expect(refused.join(' ')).not.toMatch(/bracketed|valid-until/);
  });

  it('a new proposal follows how the project is billed: the matching template and its payment terms', async () => {
    const { client, project } = await leadToProject();
    const tpls = (await get('/templates?kind=PROPOSAL').expect(200)).body as { id: string; name: string; pricingModel: string }[];
    expect(tpls.map((t) => [t.name, t.pricingModel])).toEqual(expect.arrayContaining([['Milestone-based project', 'MILESTONE'], ['Monthly retainer', 'RETAINER'], ['Fixed-price project', 'FIXED']]));
    const latest = async (id: string) => (await get(`/proposals/${id}/versions/1`).expect(200)).body as { pricingModel: string; sections: { title: string }[]; paymentTerms: { label: string; kind: string; percentageBps: number | null }[] };

    await h.http().patch(`/projects/${project.id}`).set(T()).send({ billingModel: 'MILESTONE' }).expect(200);
    const m = await latest((await post('/proposals', { projectId: project.id, title: 'Store rebuild' }).expect(201)).body.id);
    expect(m.pricingModel).toBe('MILESTONE');
    expect(m.sections.map((x) => x.title)).toContain('Milestones and payments');
    expect(m.paymentTerms.map((t) => [t.kind, t.percentageBps])).toEqual([['UPFRONT', 2000], ['MILESTONE', 3000], ['MILESTONE', 3000], ['ON_COMPLETION', 2000]]);

    // "Write proposal" from the lead uses terms of the same type.
    const q = await latest((await post('/proposals', { projectId: project.id, title: 'Quick', quick: true }).expect(201)).body.id);
    expect(q.pricingModel).toBe('MILESTONE');
    expect(q.paymentTerms.map((t) => t.kind)).toEqual(['UPFRONT', 'MILESTONE', 'MILESTONE', 'ON_COMPLETION']);

    // Once the project has milestones, each one is a payment of its own (and so its own invoice).
    for (const name of ['Design', 'Build', 'Launch']) await post(`/projects/${project.id}/milestones`, { name }).expect(201);
    const ms = await latest((await post('/proposals', { projectId: project.id, title: 'By milestone' }).expect(201)).body.id);
    expect(ms.paymentTerms.map((t) => [t.label, t.kind, t.percentageBps])).toEqual([
      ['Kickoff', 'UPFRONT', 2000], ['Design delivered', 'MILESTONE', 2666], ['Build delivered', 'MILESTONE', 2666], ['Launch delivered', 'ON_COMPLETION', 2668],
    ]);

    // A template picked by name is used as chosen.
    const fixed = tpls.find((t) => t.pricingModel === 'FIXED')!;
    expect((await latest((await post('/proposals', { projectId: project.id, title: 'x', templateId: fixed.id }).expect(201)).body.id)).pricingModel).toBe('FIXED');

    // A monthly retainer project gets the retainer template; an hourly one, monthly invoicing for time worked.
    const r = (await post('/projects', { clientId: client.id, name: 'Care plan', billingModel: 'RETAINER' }).expect(201)).body;
    const rp = await latest((await post('/proposals', { projectId: r.id, title: 'Care plan' }).expect(201)).body.id);
    expect(rp.pricingModel).toBe('RETAINER');
    expect(rp.sections.map((x) => x.title)).toContain('What the retainer covers');
    const hr = (await post('/projects', { clientId: client.id, name: 'Support', billingModel: 'HOURLY' }).expect(201)).body;
    const hp = await latest((await post('/proposals', { projectId: hr.id, title: 'Support', quick: true }).expect(201)).body.id);
    expect(hp).toMatchObject({ pricingModel: 'HOURLY', paymentTerms: [{ kind: 'NET_DAYS', label: 'Invoiced monthly for time worked' }] });

    // With no template of that type left, a template's text is kept but billed the project's way.
    await h.http().delete(`/templates/${tpls.find((t) => t.pricingModel === 'RETAINER')!.id}`).set(T()).expect(204);
    const fb = await latest((await post('/proposals', { projectId: r.id, title: 'Care plan 2' }).expect(201)).body.id);
    expect(fb.pricingModel).toBe('RETAINER');
    expect(fb.paymentTerms).toEqual([expect.objectContaining({ kind: 'NET_DAYS', label: 'Monthly fee, invoiced at the start of each month' })]);
  });

  it('a project with no billing type takes it from its accepted proposal', async () => {
    const { project } = await leadToProject();
    expect((await get(`/projects/${project.id}`).expect(200)).body.billingModel).toBeNull();
    const prop = (await post('/proposals', { projectId: project.id, title: 'Store rebuild' }).expect(201)).body;
    await h.http().put(`/proposals/${prop.id}/versions/1`).set(T()).send(CONTENT).expect(200); // MILESTONE
    await post(`/proposals/${prop.id}/versions/1/share`).expect(200);
    await post(`/proposals/${prop.id}/versions/1/decision`, { decision: 'ACCEPTED', channel: 'EMAIL' }).expect(201);
    expect((await get(`/projects/${project.id}`).expect(200)).body.billingModel).toBe('MILESTONE');
    await h.http().patch(`/projects/${project.id}`).set(T()).send({ billingModel: 'NOPE' }).expect(400);
  });

  it('accepting the proposal makes it the project source and fills the empty first scope draft', async () => {
    const { project } = await leadToProject();
    const prop = (await post('/proposals', { projectId: project.id, title: 'Store rebuild' }).expect(201)).body;
    await h.http().put(`/proposals/${prop.id}/versions/1`).set(T()).send(CONTENT).expect(200);
    await post(`/proposals/${prop.id}/versions/1/share`).expect(200);
    await post(`/proposals/${prop.id}/versions/1/decision`, { decision: 'ACCEPTED', channel: 'EMAIL' }).expect(201);
    const p = (await get(`/projects/${project.id}`).expect(200)).body;
    expect(p.proposal).toMatchObject({ id: prop.id });
    const scope = (await get(`/projects/${project.id}/scope/versions/1`).expect(200)).body;
    expect(scope.items.map((i: { kind: string; title: string }) => [i.kind, i.title])).toEqual([['REQUIREMENT', 'Checkout'], ['DELIVERABLE', 'Admin']]);

    // The agreement made from it lands in the same project without being told.
    const ag = (await post('/agreements', { proposalId: prop.id }).expect(201)).body;
    expect(ag.projectId).toBe(project.id);
    expect((await get(`/agreements?projectId=${project.id}`).expect(200)).body.items.map((x: { id: string }) => x.id)).toEqual([ag.id]);
  });

  it('starting a project from an accepted proposal (the older path) moves the proposal into it', async () => {
    const client = (await post('/clients', { type: 'COMPANY', name: 'Acme' }).expect(201)).body;
    const prop = (await post('/proposals', { clientId: client.id, title: 'Loose proposal' }).expect(201)).body;
    expect(prop.projectId).toBeNull();
    await h.http().put(`/proposals/${prop.id}/versions/1`).set(T()).send(CONTENT).expect(200);
    await post(`/proposals/${prop.id}/versions/1/share`).expect(200);
    await post(`/proposals/${prop.id}/versions/1/decision`, { decision: 'ACCEPTED', channel: 'EMAIL' }).expect(201);
    const project = (await post('/projects', { proposalId: prop.id }).expect(201)).body;
    expect((await get(`/proposals/${prop.id}`).expect(200)).body.project).toMatchObject({ id: project.id });
  });

  it('refuses another client, a closed project, and a project in another workspace', async () => {
    const { project } = await leadToProject();
    const other = (await post('/clients', { type: 'COMPANY', name: 'Other' }).expect(201)).body;
    expect((await post('/proposals', { projectId: project.id, clientId: other.id, title: 'x' }).expect(422)).body.error.code).toBe('CLIENT_MISMATCH');
    await h.http().patch(`/projects/${project.id}`).set(T()).send({ status: 'CANCELLED' }).expect(200);
    expect((await post('/proposals', { projectId: project.id, title: 'x' }).expect(409)).body.error.code).toBe('PROJECT_CLOSED');
    expect((await post('/agreements', { projectId: project.id }).expect(409)).body.error.code).toBe('PROJECT_CLOSED');

    const { token: t2 } = await seedOtherWorkspace(h);
    await h.http().post('/proposals').set(bearer(t2)).send({ projectId: project.id, title: 'x' }).expect(404);
    expect((await h.http().get(`/proposals?projectId=${project.id}`).set(bearer(t2)).expect(200)).body.items).toEqual([]);
  });

  it('the database itself refuses a proposal filed under another client’s project', async () => {
    const { project } = await leadToProject();
    const other = (await post('/clients', { type: 'COMPANY', name: 'Other' }).expect(201)).body;
    const prop = (await post('/proposals', { clientId: other.id, title: 'x' }).expect(201)).body;
    await expect(h.prisma.proposal.update({ where: { id: prop.id }, data: { projectId: project.id } })).rejects.toThrow(/same workspace and client/);
  });
});
