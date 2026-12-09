// Meetings end to end: record a call in the browser (Chromium's fake microphone), transcription by a stand-in for
// ElevenLabs Scribe, speaker names, AI drafts from a stand-in for the Claude API, editing, the requirements PDF, and the
// breakdown opened in the pricing calculator. Also a pasted transcript, and a phone-width look. Needs the seeded workspace
// (seed.cjs) and the API started with ELEVENLABS_API_BASE and ANTHROPIC_BASE_URL pointing at :4998 (run.sh does this).
const http = require('http');
const path = require('path');
const fs = require('fs');
const { chromium } = require(require.resolve('playwright-core', { paths: [path.join(__dirname, '../../apps/api')] }));
const { WEB } = require('./browser.cjs');

const out = path.join(process.env.E2E_OUT ?? '/tmp/e2e-run', 'meetings');
fs.mkdirSync(out, { recursive: true });
const ok = (m) => console.log('✓ ' + m);
const assert = (c, m) => { if (!c) throw new Error('assertion failed: ' + m); };

const words = (lines) => lines.flatMap(([speaker, start, text]) => text.split(' ').flatMap((w, i) => [
  ...(i ? [{ text: ' ', type: 'spacing', start: start + i * 0.4, end: start + i * 0.4, speaker_id: speaker }] : []),
  { text: w, type: 'word', start: start + i * 0.4, end: start + i * 0.4 + 0.3, speaker_id: speaker }]));
const STT = {
  language_code: 'en', language_probability: 0.99,
  words: words([
    ['speaker_0', 0, 'Thanks for making time. We sell handmade ceramics and want our own online store instead of Etsy.'],
    ['speaker_1', 9, 'Got it. Do you need customers to pay by card and UPI?'],
    ['speaker_0', 14, 'Yes, both. And an admin where my team can manage orders and stock. We want it live before Diwali.'],
  ]),
};
const REQUIREMENTS = {
  title: 'Online store for Clay & Co: requirements', summary: 'Clay & Co sells handmade ceramics on Etsy and wants its own online store with card and UPI payments and an admin for orders and stock, live before Diwali.',
  goals: ['Sell directly instead of through Etsy'], people: [{ name: 'Priya', role: 'Owner' }],
  requirements: [
    { area: 'Checkout', text: 'Customers can pay by card and UPI.', priority: 'must', quote: 'Yes, both.', at: 14 },
    { area: 'Admin', text: 'Staff can manage orders and stock.', priority: 'must', quote: 'an admin where my team can manage orders and stock', at: 14 },
    { area: 'Catalogue', text: 'Product pages with photos.', priority: 'should', quote: 'we sell handmade ceramics', at: 0 },
  ],
  nonFunctional: [{ text: 'Works well on phones.', quote: '', at: null }], outOfScope: ['Marketplace sync with Etsy'], decisions: ['Card and UPI at launch'],
  openQuestions: ['How many products at launch?'], actionItems: [{ task: 'Send product list', owner: 'Priya', due: 'Friday' }], risks: ['Tight Diwali deadline'],
  budget: null, timeline: 'Before Diwali',
};
const BREAKDOWN = {
  summary: 'An online store with card and UPI payments and an order and stock admin.', pricingSuggestion: 'MILESTONE', pricingReason: 'A fixed deadline and clear phases suit milestone payments.', mobile: 'cross',
  items: [
    { catalogId: 'discovery', name: 'Discovery and requirements', group: 'Planning and design', qty: 1, hoursEach: null, why: 'Confirm catalogue and flows.', quote: '' },
    { catalogId: null, name: 'Stock sync with the kiln schedule', group: 'E-commerce', qty: 1, hoursEach: 12, why: 'Stock depends on firing batches.', quote: 'manage orders and stock' },
  ],
  assumptions: ['Client supplies product photos'], exclusions: ['Etsy sync'], questions: ['How many products at launch?'],
};

const seen = [];
let page; // for a screenshot when something fails
const fake = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks); seen.push({ path: req.url, headers: req.headers, size: body.length, head: body.subarray(0, 4000).toString('latin1'), text: req.url.startsWith('/v1/messages') ? body.toString() : '' });
    const send = (s, d) => { res.writeHead(s, { 'content-type': 'application/json', 'request-id': 'req_e2e' }); res.end(JSON.stringify(d)); };
    if (req.url.startsWith('/v1/speech-to-text')) return setTimeout(() => send(200, STT), 1500); // long enough to see "Transcribing…"
    if (req.url.startsWith('/v1/messages')) {
      const p = JSON.parse(body.toString());
      const answer = (typeof p.system === 'string' ? p.system : p.system[0].text).includes('pricing calculator') ? BREAKDOWN : REQUIREMENTS;
      return setTimeout(() => send(200, { id: 'msg_e2e', type: 'message', role: 'assistant', model: p.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 900, output_tokens: 600 } }), 1200);
    }
    send(404, {});
  });
});

(async () => {
  await new Promise((r) => fake.listen(4998, '127.0.0.1', r));
  const b = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--auto-select-desktop-capture-source=Entire screen'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage(); page = p;
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(WEB + '/login'); await p.getByLabel('Email').fill('owner@example.com'); await p.getByLabel('Password').fill('a very long password 1'); await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL('**/dashboard');

  // Sidebar → Meetings, empty state.
  await p.getByRole('link', { name: 'Meetings' }).first().click(); await p.waitForURL('**/meetings');
  await p.getByText('No meetings yet').waitFor(); ok('Meetings page opens from the sidebar with an empty state');

  // Record a meeting with the fake microphone.
  await p.getByRole('button', { name: 'New meeting' }).first().click();
  const dlg = p.locator('dialog[open]');
  await dlg.getByLabel('Title').fill('Discovery call with Northwind');
  await dlg.getByLabel('Client (optional)').selectOption({ label: 'Northwind Labs' });
  await dlg.getByLabel('Project (optional)').selectOption({ label: 'Billing portal rebuild' });
  await dlg.getByLabel('How many people spoke? (optional)').selectOption('2');
  const start = dlg.getByRole('button', { name: 'Start recording' });
  assert(await start.isDisabled(), 'recording needs consent first');
  await dlg.getByText('Everyone in the meeting knows it is being recorded and agrees.').click();
  await start.click();
  await dlg.getByRole('group', { name: 'Recording' }).waitFor();
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  assert(await dlg.isVisible(), 'Escape does not close the dialog while recording');
  await p.waitForTimeout(3200);
  await dlg.screenshot({ path: `${out}/01-recording.png` });
  await dlg.getByRole('button', { name: 'Stop and save' }).click();
  await p.waitForURL(/\/meetings\/[0-9a-f-]{36}$/, { timeout: 30000 });
  const id = p.url().split('/').pop();
  ok('recorded about 3 s from the microphone, uploaded, and opened the meeting');
  await p.getByText('Transcribing…').first().waitFor({ timeout: 5000 }).catch(() => undefined);
  await p.getByText('Transcript ready').waitFor({ timeout: 30000 });
  const stt = seen.find((s) => s.path.startsWith('/v1/speech-to-text'));
  assert(stt && stt.headers['xi-api-key'] === 'e2e-elevenlabs-key', 'Scribe got the key');
  assert(/name="diarize"\r\n\r\ntrue/.test(stt.head) && /Content-Type: audio\/(webm|ogg|mp4)/i.test(stt.head) && stt.size > 5000, 'Scribe got a real recording with diarisation');
  assert(/name="num_speakers"\r\n\r\n2/.test(stt.head) && /name="model_id"\r\n\r\nscribe_v3/.test(stt.head), 'speaker count and model sent');
  ok(`transcribed (${Math.round(stt.size / 1024)} KB of audio sent to Scribe with diarisation, 2 speakers)`);
  await p.getByText('We sell handmade ceramics').waitFor();
  await p.locator('audio').waitFor();
  assert(await p.locator('audio').evaluate((a) => new Promise((r) => { if (a.readyState >= 1) r(a.duration > 1); else a.addEventListener('loadedmetadata', () => r(a.duration > 1 || a.duration === Infinity)); })), 'the recording plays back');
  ok('transcript shows speakers and the recording plays back');

  // Name the speakers.
  await p.getByRole('button', { name: 'Name speakers' }).click();
  await p.locator('dialog[open]').getByLabel('Speaker 1', { exact: true }).fill('Priya');
  await p.locator('dialog[open]').getByLabel('Speaker 2', { exact: true }).fill('Me');
  await p.getByRole('button', { name: 'Save names' }).click();
  await p.getByText('Priya:').first().waitFor(); ok('speakers renamed');
  await p.getByRole('button', { name: 'Play from 0:14' }).click();
  // Draft the requirements.
  await p.getByRole('button', { name: 'Draft with AI' }).click();
  await p.getByText(/Drafting the requirements/).first().waitFor();
  await p.getByRole('heading', { name: 'Online store for Clay & Co: requirements' }).waitFor({ timeout: 30000 });
  const msg = seen.find((s) => s.path.startsWith('/v1/messages'));
  assert(msg.headers.authorization === 'Bearer e2e-anthropic-key', 'Claude got the key');
  assert(msg.text.includes('Priya: Thanks for making time'), 'speaker names reach the prompt');
  ok('requirements drafted by AI from the named transcript');
  await p.screenshot({ path: `${out}/02-requirements.png`, fullPage: true });
  await p.getByRole('button', { name: 'Copy as Markdown' }).click(); await p.getByRole('button', { name: 'Copied' }).waitFor();
  const md = await p.evaluate(() => navigator.clipboard.readText());
  assert(md.startsWith('# Online store for Clay & Co') && md.includes('### Must have'), 'markdown copied');
  ok('copied as Markdown');
  await p.getByRole('button', { name: 'Preview PDF' }).click();
  // Browsers without a PDF viewer (CI's headless build) get Open / Download instead of the frame; both mean the PDF loaded.
  await p.locator('dialog[open]').locator('iframe, :text("can’t show PDFs")').first().waitFor({ timeout: 20000 }); await p.waitForTimeout(800);
  assert(await p.locator('dialog[open]').getByRole('button', { name: 'Download PDF' }).isEnabled(), 'the PDF loaded');
  await p.locator('dialog[open]').screenshot({ path: `${out}/03-requirements-pdf.png` });
  await p.locator('dialog[open]').getByRole('button', { name: 'Close' }).first().click();
  ok('requirements PDF previews');

  // Edit the requirements.
  await p.getByRole('region', { name: 'AI drafts' }).getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = p.locator('dialog[open]');
  await ed.getByLabel('Title').fill('Clay & Co store: requirements');
  await ed.getByRole('button', { name: 'Add a requirement' }).click();
  await ed.getByLabel('Area 4', { exact: true }).fill('Shipping'); await ed.getByLabel('Requirement 4', { exact: true }).fill('Show delivery charges at checkout.'); await ed.getByLabel('Priority 4').selectOption('must');
  await ed.getByRole('button', { name: 'Save' }).click();
  await p.getByRole('heading', { name: 'Clay & Co store: requirements' }).waitFor();
  await p.getByText('Show delivery charges at checkout.').waitFor();
  await p.getByText('Drafted by AI, edited by you.').waitFor(); ok('requirements edited and saved');

  // Breakdown → pricing calculator.
  await p.getByRole('tab', { name: /Proposal breakdown/ }).click();
  await p.getByRole('button', { name: 'Draft with AI' }).click();
  await p.getByText('Stock sync with the kiln schedule').waitFor({ timeout: 30000 });
  await p.getByText('Suggested pricing: By milestone.').waitFor(); ok('proposal breakdown drafted, with a pricing suggestion');
  await p.screenshot({ path: `${out}/04-breakdown.png`, fullPage: true });
  await p.getByRole('button', { name: 'Open in pricing calculator' }).click();
  await p.waitForURL(/\/estimator\?projectId=/);
  await p.getByRole('heading', { name: 'Price calculator' }).waitFor();
  await p.getByLabel('Discovery and requirements, hours').waitFor();
  assert(await p.locator('input[value="Stock sync with the kiln schedule"]').count() === 1, 'custom line carried over');
  await p.waitForTimeout(400); await p.screenshot({ path: `${out}/05-in-calculator.png`, fullPage: true });
  ok('breakdown opened in the pricing calculator for the project');
  // Opening again asks before replacing what is there.
  await p.goto(`${WEB}/meetings/${id}`); await p.getByRole('tab', { name: /Proposal breakdown/ }).click();
  await p.getByRole('button', { name: 'Open in pricing calculator' }).click();
  await p.getByRole('button', { name: 'Replace and open' }).click(); await p.waitForURL(/\/estimator/); ok('asks before replacing an estimate already in the calculator');

  // A pasted transcript is ready at once.
  await p.goto(WEB + '/meetings?new=1');
  const d2 = p.locator('dialog[open]');
  await d2.getByRole('tab', { name: 'Paste transcript' }).click();
  await d2.getByLabel('Title').fill('Follow-up with Acme');
  await d2.getByLabel('Transcript').fill('Rahul: We need a store locator with a map and opening hours.\nMe: Should it work on phones?\nRahul: Yes, mostly phones.');
  await d2.getByRole('button', { name: 'Save transcript' }).click();
  await p.waitForURL(/\/meetings\/[0-9a-f-]{36}$/); await p.getByText('Transcript ready').waitFor();
  await p.getByText('We need a store locator').waitFor(); ok('pasted transcript saved and ready to draft');
  // Recording with the call's tab: your mic and the call go on separate channels, and Scribe is asked to use them.
  await p.goto(WEB + '/meetings?new=1');
  const d3 = p.locator('dialog[open]');
  await d3.getByLabel('Title').fill('Call with Acme over Meet');
  await d3.getByText('Also record the call from a browser tab').click();
  await d3.getByText('Everyone in the meeting knows it is being recorded and agrees.').click();
  await d3.getByRole('button', { name: 'Start recording' }).click();
  await d3.getByText('with call audio').waitFor({ timeout: 10000 });
  await p.waitForTimeout(2500);
  await d3.getByRole('button', { name: 'Stop and save' }).click();
  await p.waitForURL(/\/meetings\/[0-9a-f-]{36}$/, { timeout: 30000 }); await p.getByText('Transcript ready').waitFor({ timeout: 30000 });
  const split = seen.filter((x) => x.path.startsWith('/v1/speech-to-text')).pop();
  assert(/name="use_multi_channel"\r\n\r\ntrue/.test(split.head) && !/num_speakers/.test(split.head), 'multichannel requested for a split recording');
  assert(split.head.includes('\x9f\x81\x02'), 'the recording is stereo (Opus track with 2 channels)');
  ok('recording with the call tab: mic and call on separate channels, multichannel transcription requested');

  await p.goto(WEB + '/meetings'); await p.getByText('Discovery call with Northwind').waitFor(); await p.getByText('Follow-up with Acme').waitFor(); await p.getByText('Call with Acme over Meet').waitFor();
  await p.screenshot({ path: `${out}/06-list.png` }); ok('both meetings listed');

  // Phone width.
  const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
  const pp = await phone.newPage(); pp.on('pageerror', (e) => errs.push(e.message));
  await pp.goto(`${WEB}/meetings/${id}`); await pp.getByRole('heading', { name: 'Discovery call with Northwind' }).waitFor({ timeout: 20000 });
  const sw = await pp.evaluate(() => document.documentElement.scrollWidth); assert(sw <= 390, `no sideways scroll on a phone (${sw})`);
  await pp.screenshot({ path: `${out}/07-phone.png`, fullPage: true }); ok('meeting page fits a phone');

  assert(errs.length === 0, 'page errors: ' + errs.join('; '));
  await b.close(); fake.close();
  console.log('MEETINGS PASSED');
})().catch(async (e) => { console.error(e); await page?.screenshot({ path: `${out}/failed.png`, fullPage: true }).catch(() => undefined); process.exit(1); });
