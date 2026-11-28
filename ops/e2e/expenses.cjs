// Is this project worth it? The owner records what it cost (one expense billable, with a receipt) and a business expense,
// bills the billable one with the hours, and reads profit on the project and expenses in Finance and on the dashboard.
const path = require('path');
const fs = require('fs');
const { launch, WEB, API } = require('./browser.cjs');

const out = path.join(process.env.E2E_OUT ?? '/tmp/e2e-run', 'expenses');
fs.mkdirSync(out, { recursive: true });
const PW = 'a very long password 1';
const ok = (m) => console.log('✓ ' + m);
const today = new Date().toLocaleDateString('en-CA');

(async () => {
  const setup = await (await fetch(API + '/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Gorakh Chavan', email: 'owner@example.com', password: PW, workspaceName: 'Gorakh Studio', defaultCurrency: 'INR' }) })).json();
  const call = async (m, u, b) => { const r = await fetch(API + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + setup.accessToken }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${u} ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
  await call('PATCH', '/workspace/profile', { addressLine1: '12 MG Road', city: 'Pune', country: 'IN', defaultTaxBps: 1800 });
  const c = await call('POST', '/clients', { type: 'COMPANY', name: 'Northwind Labs' });
  const pr = await call('POST', '/projects', { clientId: c.id, name: 'Billing portal' });
  // Already earned: ₹1,18,000 invoiced (₹1,00,000 + 18% GST) and paid in full.
  const inv = await call('POST', '/invoices', { clientId: c.id, projectId: pr.id, currency: 'INR', lines: [{ description: 'Design phase', quantity: '1', unitRate: '100000', taxBps: 1800 }] });
  await call('POST', `/invoices/${inv.id}/issue`, {});
  await call('POST', '/payments', { clientId: c.id, amount: '118000', currency: 'INR', receivedAt: today, method: 'BANK_TRANSFER', allocations: [{ invoiceId: inv.id, amount: '118000' }] });
  await call('POST', `/projects/${pr.id}/time`, { date: today, minutes: 600, description: 'Design', billable: false });
  await call('POST', `/projects/${pr.id}/time`, { date: today, minutes: 120, description: 'Extra build' });

  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(WEB + '/login'); await p.getByLabel('Email').fill('owner@example.com'); await p.getByLabel('Password').fill(PW); await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL('**/dashboard');

  // 1. A project cost, billable, with a receipt, from the Create menu.
  await p.getByRole('button', { name: 'Create', exact: true }).click(); await p.getByRole('menuitem', { name: /Expense/ }).click();
  let d = p.locator('dialog[open]');
  await d.getByLabel('Amount').fill('1299'); await d.getByLabel('What was it for').fill('Stock photos'); await d.getByLabel('Paid to (optional)').fill('Shutterstock');
  const opt = await d.getByLabel('Project').locator('option', { hasText: 'Billing portal' }).getAttribute('value'); await d.getByLabel('Project').selectOption(opt);
  await d.getByLabel('Bill this to the client').check();
  await d.getByLabel('Receipt (optional)').setInputFiles(path.join(__dirname, '../../apps/api/test/fixtures-signature.png'));
  await p.screenshot({ path: out + '/1-record.png' });
  await d.getByRole('button', { name: 'Record expense' }).click(); await d.waitFor({ state: 'hidden' });
  ok('a billable project expense with a receipt, recorded from the Create menu');

  // 2. A business expense: no project, and it cannot be billed.
  await p.getByRole('button', { name: 'Create', exact: true }).click(); await p.getByRole('menuitem', { name: /Expense/ }).click();
  d = p.locator('dialog[open]');
  await d.getByLabel('Amount').fill('499'); await d.getByLabel('What was it for').fill('Figma'); await d.getByLabel('Category').selectOption('SOFTWARE');
  if (await d.getByLabel('Bill this to the client').count()) { await p.screenshot({ path: out + '/debug.png' }); throw new Error('a business expense should not offer billing: project=' + await d.getByLabel('Project').inputValue()); }
  await d.getByRole('button', { name: 'Record expense' }).click(); await d.waitFor({ state: 'hidden' });
  ok('a business expense, with no project and no billing');

  // 3. Profit on the project's Money tab: ₹1,00,000 received before tax, ₹1,299 spent, 12 hours logged.
  await p.goto(`${WEB}/projects/${pr.id}`); await p.getByRole('tab', { name: 'Money' }).click();
  const profit = p.getByRole('region', { name: 'Profit' }).or(p.locator('[aria-labelledby="profit-h"]'));
  await profit.getByText('₹1,00,000.00').first().waitFor();
  const text = (await profit.innerText()).replace(/\s+/g, ' ');
  for (const want of ['₹1,299.00', '₹98,701.00', '₹1,299.00 still to bill', '₹8,225.08', '12:00 logged']) if (!text.includes(want)) throw new Error(`profit card should show ${want}: ${text}`);
  await p.getByText('To bill', { exact: true }).waitFor();
  await p.screenshot({ path: out + '/2-profit.png', fullPage: true });
  ok('profit: ₹1,00,000 received (GST left out) − ₹1,299 = ₹98,701, ₹8,225 per hour logged; the expense waits to be billed');

  // 4. Bill the hours and the expense together.
  await p.getByRole('tab', { name: 'Time' }).click(); await p.getByRole('button', { name: /^Bill 2/ }).click();
  d = p.locator('dialog[open]');
  await d.getByLabel('Hourly rate').fill('2000'); await d.getByLabel(/Add 1 billable expense \(1299\.00 INR\) at cost/).waitFor();
  await d.getByRole('button', { name: 'Create draft', exact: true }).click(); await p.waitForURL(/invoices\/[0-9a-f-]{36}$/);
  await p.getByLabel(/^Line 2 description$/).waitFor();
  if (!/^Stock photos \(Shutterstock\)/.test(await p.getByLabel(/^Line 2 description$/).inputValue())) throw new Error('the expense should be the second invoice line');
  await p.screenshot({ path: out + '/3-invoice.png', fullPage: true });
  await p.goto(`${WEB}/projects/${pr.id}?tab=invoices`); await p.getByText(/On a draft/).waitFor();
  ok('billing 2 hours adds the expense at cost as its own line; the expense now shows it is on the draft');

  // 5. Finance and the dashboard.
  await p.goto(WEB + '/finance?tab=expenses'); await p.getByText('Total: ₹1,798.00').waitFor();
  await p.getByLabel('Which expenses').selectOption('none'); await p.getByText('Shown: ₹499.00').waitFor();
  await p.screenshot({ path: out + '/4-finance.png', fullPage: true });
  await p.goto(WEB + '/dashboard'); await p.getByRole('link', { name: 'Expenses' }).waitFor();
  const money = (await p.getByRole('region', { name: 'Money' }).or(p.locator('[aria-label="Money"]')).innerText()).replace(/\s+/g, ' ');
  if (!money.includes('₹1,798.00')) throw new Error('dashboard should show ₹1,798 spent: ' + money);
  ok('Finance lists every expense with totals and a business-only filter; the dashboard shows the period’s expenses');

  await b.close();
  console.log('EXPENSES OK');
})().catch((e) => { console.error(e); process.exit(1); });
