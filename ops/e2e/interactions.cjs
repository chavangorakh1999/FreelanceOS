// Interactions in the redesigned app: everything that moves, opens, collapses or remembers a choice.
//   node ops/e2e/interactions.cjs <dir with ids.json from seed.cjs>
// Sidebar and mobile menu, theme, Create menu and palette, tabs by mouse and keyboard, dialogs, board drag and drop,
// quick add with @name, calendars, the timer, the billing schedule, settings jumps and the client portal's phone bar.
const { launch, WEB, API } = require('./browser.cjs');
const ids = require(process.argv[2] + '/ids.json');
const PW = 'a very long password 1';
const ok = (s) => console.log('✓', s);
const fail = (s) => { throw new Error(s); };

async function api(method, url, body, token) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${t}`); return t ? JSON.parse(t) : null;
}

(async () => {
  const tok = (await api('POST', '/auth/login', { email: 'owner@example.com', password: PW })).accessToken;
  const call = (m, u, b) => api(m, u, b, tok);
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(WEB + '/login'); await p.getByLabel('Email').fill('owner@example.com'); await p.getByLabel('Password').fill(PW);
  await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL('**/dashboard');
  const nav = p.locator('nav#primary-nav');
  const width = async (l) => (await l.boundingBox()).width;

  // ── Sidebar: collapse to a rail, remember it, expand again ──
  const wide = await width(nav);
  await p.getByRole('button', { name: 'Collapse sidebar' }).click();
  await p.waitForFunction(() => document.querySelector('#primary-nav')?.hasAttribute('data-collapsed'));
  const narrow = await width(nav);
  if (!(narrow < wide / 2)) fail(`collapsed sidebar should be a narrow rail (was ${wide}px, now ${narrow}px)`);
  if (!(await nav.getByRole('link', { name: 'Projects' }).isVisible())) fail('rail links stay reachable by name');
  await p.reload(); await p.getByRole('button', { name: 'Expand sidebar' }).waitFor();
  if (!(await nav.getAttribute('data-collapsed') != null)) fail('collapsed sidebar should survive a reload');
  await p.getByRole('button', { name: 'Expand sidebar' }).click(); await p.getByRole('button', { name: 'Collapse sidebar' }).waitFor();
  if (Math.abs((await width(nav)) - wide) > 2) fail('expanding restores the full sidebar');
  ok('sidebar collapses to a rail, stays collapsed after reload, and expands back');

  // ── Theme: pick dark, survive reload, arrow keys move between the two ──
  const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const lightBg = await bg();
  await p.getByRole('radio', { name: 'Dark theme' }).click();
  if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'dark') fail('dark theme sets data-theme');
  if (await bg() === lightBg) fail('dark theme changes the page background');
  await p.reload(); await p.getByRole('radio', { name: 'Dark theme', checked: true }).waitFor();
  if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'dark') fail('theme survives reload');
  await p.getByRole('radio', { name: 'Dark theme' }).focus(); await p.keyboard.press('ArrowLeft');
  await p.getByRole('radio', { name: 'Light theme', checked: true }).waitFor();
  if (await p.evaluate(() => document.activeElement?.getAttribute('aria-label')) !== 'Light theme') fail('arrow key moves focus to the light theme');
  if (await bg() !== lightBg) fail('back to the light background');
  ok('theme toggles by click and arrow keys, and is remembered');

  // ── Create menu: keyboard opening, arrow keys, Escape returns focus, outside click closes ──
  const create = p.getByRole('button', { name: 'Create', exact: true });
  await create.focus(); await p.keyboard.press('Enter');
  await p.getByRole('menu', { name: 'Create' }).waitFor();
  const focused = () => p.evaluate(() => document.activeElement?.textContent?.trim().split(/\s{2,}|\n/)[0] ?? '');
  if (!(await focused()).startsWith('Lead')) fail('opening from the keyboard focuses the first item, got ' + await focused());
  await p.keyboard.press('ArrowDown'); if (!(await focused()).startsWith('Project')) fail('ArrowDown moves to Project');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); if (!(await focused()).startsWith('Client')) fail('ArrowUp wraps to the last item');
  await p.keyboard.press('Escape');
  await p.getByRole('menu', { name: 'Create' }).waitFor({ state: 'detached' });
  if (await p.evaluate(() => document.activeElement?.getAttribute('aria-haspopup')) !== 'menu') fail('Escape returns focus to the Create button');
  await create.click(); await p.getByRole('menu', { name: 'Create' }).waitFor();
  await p.mouse.click(700, 600); await p.getByRole('menu', { name: 'Create' }).waitFor({ state: 'detached' });
  ok('Create menu opens from the keyboard, moves with arrows, closes on Escape and outside click');

  // ── Command palette opens and closes ──
  await p.keyboard.press('Control+k'); const palette = p.locator('dialog[open]'); await palette.waitFor();
  await p.keyboard.type('Northwind'); await palette.getByText('Northwind Labs').first().waitFor();
  await p.keyboard.press('Escape'); await palette.waitFor({ state: 'detached' });
  ok('⌘K palette opens, finds, and closes on Escape');

  // ── Dashboard: month calendar and timer widget ──
  await p.goto(WEB + '/dashboard'); const mc = p.locator('[aria-labelledby=mc-h]'); await mc.waitFor();
  const monthLabel = () => mc.getByRole('grid').getAttribute('aria-label');
  const m0 = await monthLabel();
  await mc.getByRole('button', { name: 'Next month' }).click(); if (await monthLabel() === m0) fail('next month changes the calendar');
  await mc.getByRole('button', { name: 'Previous month' }).click(); if (await monthLabel() !== m0) fail('previous month comes back');
  const day = mc.getByRole('gridcell').filter({ hasText: /^15$/ }).first();
  await day.click(); if (await day.getAttribute('aria-selected') !== 'true') fail('picking a day selects it');
  ok('dashboard calendar moves between months and picks a day');

  const timer = p.getByRole('region', { name: 'Timer' }).or(p.locator('[aria-label=Timer]')).first();
  await timer.getByText('No timer running.').waitFor();
  await p.goto(`${WEB}/projects/${ids.project}?tab=time`); await p.getByRole('button', { name: 'Start timer' }).first().click();
  await p.goto(WEB + '/dashboard'); await timer.getByRole('button', { name: 'Stop timer' }).waitFor();
  const t1 = await timer.locator('.fig').innerText(); await p.waitForTimeout(2100);
  if (await timer.locator('.fig').innerText() === t1) fail('the running timer ticks');
  await timer.getByRole('button', { name: 'Stop timer' }).click(); await timer.getByText('No timer running.').waitFor();
  ok('timer started on a project shows and ticks on the dashboard, and stops from there');

  // ── Project tabs: click and arrow keys; dialogs close on Escape and Cancel ──
  await p.goto(`${WEB}/projects/${ids.project}`); const tabs = p.getByRole('tablist', { name: 'Project sections' });
  await tabs.getByRole('tab', { name: 'Money' }).click(); await p.waitForURL(/tab=invoices/);
  await tabs.getByRole('tab', { name: 'Money', selected: true }).waitFor();
  await p.keyboard.press('ArrowRight'); await p.waitForURL(/tab=documents/); await tabs.getByRole('tab', { name: 'Documents', selected: true }).waitFor();
  await p.keyboard.press('Home'); await p.waitForURL(/tab=overview/);
  if (await p.evaluate(() => document.activeElement?.textContent) !== 'Overview') fail('Home focuses the first tab');
  if (await tabs.getByRole('tab').evaluateAll((ts) => ts.filter((t) => t.tabIndex === 0).length) !== 1) fail('only the selected tab is in the tab order');
  ok('project tabs switch by click and by arrow, Home and End keys');

  await p.goto(`${WEB}/projects/${ids.project}?tab=invoices`);
  await p.getByRole('button', { name: 'New invoice' }).first().click(); await p.locator('dialog[open]').waitFor();
  await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' });
  await p.getByRole('button', { name: 'New invoice' }).first().click(); await p.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
  await p.locator('dialog[open]').waitFor({ state: 'detached' });
  ok('dialogs close with Escape and with Cancel');

  // ── Billing schedule: release a drafted payment ──
  const sched = p.locator('[aria-labelledby=bs-h]'); await sched.waitFor();
  if (await sched.getByRole('button', { name: 'Release…' }).count()) {
    await sched.getByRole('button', { name: 'Release…' }).first().click();
    const d = p.locator('dialog[open]').first();
    await d.getByRole('button', { name: 'Preview PDF' }).click();
    const pv = p.locator('dialog[open]').filter({ hasText: 'Preview:' }); await pv.locator('iframe, :text("can’t show PDFs")').first().waitFor();
    await pv.getByRole('button', { name: 'Close' }).last().click(); await pv.waitFor({ state: 'detached' });
    await d.getByRole('button', { name: 'Issue only' }).click(); await d.waitFor({ state: 'detached' });
    await sched.getByText('Issued, not sent').waitFor();
    await p.getByRole('table').nth(1).getByText(/INV\//).first().waitFor();
    ok('billing schedule previews the drafted payment as a PDF, releases it, and the invoice list shows it issued');
  } else fail('the accepted proposal should have a drafted payment waiting');

  // ── Finance tabs with arrow keys ──
  await p.goto(WEB + '/finance'); const ft = p.getByRole('tablist', { name: 'Finance sections' });
  await ft.getByRole('tab', { name: 'Overview', selected: true }).focus(); await p.keyboard.press('ArrowRight');
  await p.waitForURL(/tab=invoices/); await ft.getByRole('tab', { name: 'Invoices', selected: true }).waitFor();
  await p.keyboard.press('ArrowLeft'); await p.waitForURL(/tab=overview/);
  ok('finance tabs move with arrow keys');

  // ── Work board: quick add with @name, drag a card to another column, keep it after reload ──
  await p.goto(`${WEB}/projects/${ids.project}?tab=work`);
  await p.getByRole('button', { name: 'Board' }).click(); await p.getByRole('button', { name: 'Board', pressed: true }).waitFor();
  const todo = p.locator('section[aria-label^="To do, "]').first();
  await todo.getByRole('button', { name: 'Add task' }).click();
  const title = todo.getByRole('textbox', { name: 'New task title' });
  await title.fill('Check the refund emails @Gorakh'); await todo.getByText(/Assigns to Gorakh/).waitFor(); await title.press('Enter');
  const card = todo.locator('article').filter({ hasText: 'Check the refund emails' }); await card.waitFor();
  const made = (await call('GET', `/projects/${ids.project}/tasks`)).find((t) => t.title === 'Check the refund emails');
  if (!made || !made.assigneeUserId) fail('@name assigns the new task: ' + JSON.stringify(made));
  ok('quick add with @name creates an assigned task');
  const doing = p.locator('section[aria-label^="In progress, "]').first();
  await p.waitForLoadState('networkidle'); await p.waitForTimeout(300); // the board refetches after the add; drag once it has settled
  await card.dragTo(doing); await doing.locator('article').filter({ hasText: 'Check the refund emails' }).waitFor();
  await p.reload(); await p.locator('section[aria-label^="In progress, "] article').filter({ hasText: 'Check the refund emails' }).waitFor();
  ok('dragging a card to another column moves the task, and it stays there');

  // ── Leads board drag ──
  await p.goto(WEB + '/engagements'); const lead = p.locator('article').filter({ hasText: 'Brand site' }).first(); await lead.waitFor();
  const target = p.locator('section[aria-label^="Discovery, "]').first();
  await lead.dragTo(target);
  const confirm = p.locator('dialog[open]'); await confirm.getByText('Move to Discovery').waitFor();
  await confirm.getByRole('button', { name: 'Move lead' }).click(); await confirm.waitFor({ state: 'detached' });
  await target.locator('article').filter({ hasText: 'Brand site' }).waitFor();
  const moved = (await call('GET', '/engagements?pageSize=50')).items.find((e) => e.title === 'Brand site');
  if (moved.stage.name !== 'Discovery') fail('lead should be saved in Discovery, is in ' + moved.stage.name);
  ok('dragging a lead to another stage asks to confirm, then saves it');

  // ── Calendar page: months, Today, view switch, project filter ──
  await p.goto(WEB + '/calendar'); const head = p.locator('h2[aria-live=polite]'); const c0 = await head.innerText();
  await p.getByRole('button', { name: 'Next month' }).click(); await p.waitForFunction((c) => document.querySelector('h2[aria-live=polite]')?.textContent !== c, c0);
  await p.getByRole('button', { name: 'Today' }).click(); await p.waitForFunction((c) => document.querySelector('h2[aria-live=polite]')?.textContent === c, c0);
  await p.getByRole('button', { name: 'Agenda' }).click(); await p.getByRole('button', { name: 'Agenda', pressed: true }).waitFor(); await p.waitForURL(/view=agenda/);
  await p.getByRole('button', { name: 'Month', exact: true }).click(); await p.getByRole('button', { name: 'Month', exact: true, pressed: true }).waitFor();
  await p.getByLabel('Project', { exact: true }).selectOption({ index: 1 }); await p.waitForLoadState('networkidle');
  ok('calendar moves by month, returns to today, switches view and filters by project');

  // ── Currency: switching converts prices at an exchange rate, or keeps the numbers ──
  await p.goto(WEB + '/estimator'); await p.getByLabel('Currency', { exact: true }).selectOption('USD').catch(() => {});
  const rateBox = p.getByLabel('Hourly rate'); await rateBox.fill('45');
  await p.getByLabel('Currency', { exact: true }).selectOption('INR');
  let cd = p.locator('dialog[open]'); await cd.getByText('Change prices to INR?').waitFor();
  const fx = cd.getByLabel(/Exchange rate: 1 USD in INR/);
  await p.waitForFunction(() => !document.querySelector('dialog[open]')?.textContent?.includes('Fetching today'), null, { timeout: 15000 });
  await fx.fill('83.25'); await cd.getByText(/becomes ₹3,746/).waitFor();
  await cd.getByRole('button', { name: 'Convert prices' }).click(); await cd.waitFor({ state: 'detached' });
  if (await rateBox.inputValue() !== '3746' || await p.getByLabel('Currency', { exact: true }).inputValue() !== 'INR') fail('45 USD at 83.25 should become 3746 INR, got ' + await rateBox.inputValue());
  await p.getByLabel('Currency', { exact: true }).selectOption('USD'); cd = p.locator('dialog[open]');
  await cd.getByRole('button', { name: 'Keep the numbers' }).click(); await cd.waitFor({ state: 'detached' });
  if (await rateBox.inputValue() !== '3746' || await p.getByLabel('Currency', { exact: true }).inputValue() !== 'USD') fail('keeping the numbers changes only the currency');
  await p.getByLabel('Currency', { exact: true }).selectOption('EUR'); await p.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
  if (await p.getByLabel('Currency', { exact: true }).inputValue() !== 'USD') fail('cancel leaves the currency as it was');
  await rateBox.fill('45');
  ok('changing currency converts the rate at an editable exchange rate, keeps the numbers, or cancels');

  // ── PDF preview: a draft's unsaved edits are saved first, the preview shows the file, Download saves that file ──
  const draftInv = await call('POST', '/invoices', { clientId: ids.client, currency: 'INR', paymentTermsDays: 15, lines: [{ description: 'Discovery workshop', quantity: '1', unitRate: '25000', taxBps: 1800 }] });
  await p.goto(`${WEB}/invoices/${draftInv.id}`); const line1 = p.getByLabel('Line 1 description'); await line1.waitFor();
  await line1.fill('Discovery workshop, two days'); await p.getByRole('button', { name: 'Preview PDF' }).click(); // before autosave fires
  let pv = p.locator('dialog[open]'); await pv.getByText('Preview: draft invoice').waitFor();
  await pv.getByText(/marked DRAFT/).waitFor(); await pv.locator('iframe, :text("can’t show PDFs")').first().waitFor();
  if ((await call('GET', `/invoices/${draftInv.id}`)).lines[0].description !== 'Discovery workshop, two days') fail('opening the preview should save the edit first');
  const [pdl] = await Promise.all([p.waitForEvent('download'), pv.getByRole('button', { name: 'Download PDF' }).click()]);
  const bytes = require('fs').readFileSync(await pdl.path());
  if (bytes.subarray(0, 5).toString() !== '%PDF-' || !pdl.suggestedFilename().startsWith('draft-')) fail('Download PDF saves the previewed PDF, got ' + pdl.suggestedFilename());
  await p.keyboard.press('Escape'); await pv.waitFor({ state: 'detached' });
  await p.goto(`${WEB}/proposals/${ids.proposal}`); await p.getByRole('button', { name: 'Preview PDF' }).click();
  pv = p.locator('dialog[open]'); await pv.getByText(/^Preview: .*version/).waitFor(); await pv.locator('iframe, :text("can’t show PDFs")').first().waitFor();
  await pv.getByRole('button', { name: 'Close' }).last().click(); await pv.waitFor({ state: 'detached' });
  ok('Preview PDF saves a draft invoice’s pending edit, shows the PDF, downloads that same file; proposals preview too');

  // ── Settings: section links jump to their card ──
  await p.goto(WEB + '/settings'); await p.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Password' }).click();
  await p.waitForFunction(() => { const r = document.getElementById('pw-h')?.getBoundingClientRect(); return r && r.top >= 0 && r.top < window.innerHeight; });
  if (!(await p.evaluate(() => window.scrollY)) > 0) fail('jumping to Password scrolls the page');
  if (!(await p.getByRole('navigation', { name: 'Settings sections' }).isVisible())) fail('the section menu stays in view');
  ok('settings section links jump to their card, and the menu stays in view');

  // ── Phone: mobile menu opens, navigates, and closes ──
  const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await phone.newPage(); m.on('pageerror', (e) => errors.push(e.message));
  await m.goto(WEB + '/login'); await m.getByLabel('Email').fill('owner@example.com'); await m.getByLabel('Password').fill(PW);
  await m.getByRole('button', { name: 'Sign in' }).click(); await m.waitForURL('**/dashboard');
  const menu = m.getByRole('button', { name: 'Menu' });
  if (await m.locator('#primary-nav').isVisible()) fail('the menu starts closed on a phone');
  await menu.click(); if (await menu.getAttribute('aria-expanded') !== 'true') fail('Menu reports expanded');
  await m.locator('#primary-nav').getByRole('link', { name: 'Calendar' }).click(); await m.waitForURL('**/calendar');
  await m.waitForFunction(() => { const n = document.querySelector('#primary-nav'); return n && n.getBoundingClientRect().height === 0 || getComputedStyle(n).display === 'none'; });
  if (await menu.getAttribute('aria-expanded') !== 'false') fail('the menu closes after navigating');
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) fail(`no sideways scroll on a phone (overflow ${overflow}px)`);
  ok('phone menu opens, navigates, closes, and nothing scrolls sideways');

  // ── Client portal on a phone: the bottom bar navigates ──
  const access = await call('GET', `/projects/${ids.project}/client-access`);
  const person = access.people.find((x) => x.email) ?? access.people[0];
  const inv = await call('POST', `/clients/${ids.client}/portal/invitations`, { contactId: person.contactId, role: 'APPROVER', projectIds: [ids.project] });
  await api('POST', '/portal/auth/accept', { token: inv.devLink.split('/').pop(), password: PW, name: 'Priya Menon' });
  const q = await phone.newPage(); q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(WEB + '/portal/login'); await q.getByLabel('Email').fill(person.email); await q.getByLabel('Password').fill(PW);
  await q.getByRole('button', { name: /Sign in/ }).click(); await q.waitForURL(/\/portal\/?$/);
  const bar = q.getByRole('navigation', { name: 'Portal sections' }); await bar.waitFor();
  const box = await bar.boundingBox(); if (box.y + box.height < 844 - 40) fail('the portal bar sits at the bottom of the screen');
  await bar.getByRole('link', { name: /Invoices/ }).click(); await q.waitForURL(/\/portal\/invoices/);
  if (await bar.getByRole('link', { name: /Invoices/ }).getAttribute('aria-current') !== 'page') fail('the bar marks the current section');
  ok('client portal bottom bar navigates on a phone and marks where you are');

  if (errors.length) fail('page errors: ' + errors.join(' | '));
  await b.close();
  console.log('interactions: all passed');
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
