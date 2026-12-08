import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = {
  title: { absolute: 'FreelanceOS: run your freelance business in one place' },
  description: 'Leads, proposals, agreements, projects, time and invoices for freelancers and small studios. Proposals price themselves, accepted payments become draft invoices, and clients get their own portal.',
};

// Server-rendered and static: the design system's tokens, no images. The product's own shapes illustrate it.
// (Class strings are inlined: ui.tsx is a client module and its exports can't be imported into a server component.)
const btn = 'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-medium';
const ink = `btn-ink ${btn}`;
const card = `btn-card ${btn}`;

const FLOW = ['Lead', 'Proposal', 'Agreement', 'Project', 'Invoice', 'Paid'];

const FEATURES: { title: string; body: string; tone: string; mark: string }[] = [
  { title: 'Proposals that price themselves', body: 'Pick features from a researched catalogue and the calculator adds testing, management and contingency. Hourly work is priced in hours, milestones by phase, fixed fees by deliverable.', tone: 'bg-lilac-50 text-lilac-ink', mark: '₹' },
  { title: 'Agreements, signed', body: 'The agreement fills in from the accepted proposal. You sign in the app, your client signs in their portal, drawn or uploaded.', tone: 'bg-mint-50 text-mint-ink', mark: '✓' },
  { title: 'Scope that holds', body: 'Approve a baseline scope, then route every change through a change request with its cost and timeline, approved by both sides.', tone: 'bg-amber-50 text-amber-ink', mark: '⇄' },
  { title: 'Work and time together', body: 'A board per project with @name quick add and drag and drop, a timer on the dashboard, and hours that turn into invoice lines.', tone: 'bg-rose-50 text-rose-ink', mark: '◷' },
  { title: 'A billing schedule, not a spreadsheet', body: 'When a client accepts, each payment term becomes a draft invoice, and so does each approved change. Release them as they fall due.', tone: 'bg-lilac-50 text-lilac-ink', mark: '≡' },
  { title: 'A portal for your client', body: 'Clients read and accept proposals, sign, approve scope and changes, comment, download files and pay invoices online.', tone: 'bg-mint-50 text-mint-ink', mark: '◎' },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="FreelanceOS home">
          <span aria-hidden="true" className="btn-ink flex size-9 items-center justify-center rounded-full text-[15px] font-semibold">F</span>
          <span className="text-[17px] font-semibold tracking-[-0.02em]">FreelanceOS</span>
        </Link>
        <nav aria-label="Page" className="ml-8 hidden gap-1 md:flex">
          {[['#features', 'Features'], ['#billing', 'Billing'], ['#portal', 'Client portal']].map(([h, l]) => (
            <a key={h} href={h} className="rounded-full px-3.5 py-2 text-sm text-ink-2 hover:bg-card hover:text-ink">{l}</a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:block"><ThemeToggle /></span>
          <Link href="/login" className="rounded-full px-2.5 py-2 text-sm font-medium text-ink-2 hover:text-ink sm:px-3.5">Sign in</Link>
          <Link href="/dashboard" className={`${ink} h-10 px-4`}>Get started</Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-16">
          <div>
            <p className="inline-flex h-8 items-center gap-2 rounded-full bg-card px-3.5 text-[13px] font-medium text-ink-2 shadow-card">
              <span aria-hidden="true" className="size-2 rounded-full bg-lilac-ink" />For freelancers and small studios
            </p>
            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px]">From first conversation to final payment.</h1>
            <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
              Leads, proposals, agreements, projects, time and invoices in one calm place. Price the work, get it signed,
              deliver it, and get paid, without copying a number from one tool to another.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/dashboard" className={ink}>Start your workspace</Link>
              <a href="#features" className={card}>See how it works</a>
            </div>
            <p className="mt-4 text-[13px] text-muted">Your first visit sets up the owner account. Clients sign in at <Link href="/portal/login" className="underline hover:text-ink">the client portal</Link>.</p>
          </div>

          {/* The product's own shapes: a timer, a calendar and the billing schedule */}
          <div aria-hidden="true" className="relative grid gap-4 sm:grid-cols-2">
            <div className="glow-lilac flex min-h-[180px] flex-col justify-between rounded-card p-5 shadow-card">
              <span className="text-[13px] font-medium text-ink-2">Timer</span>
              <div>
                <div className="fig text-[44px] font-semibold leading-none tracking-[-0.03em]">1:24:07</div>
                <p className="mt-2 text-[13px] text-ink-2">Billing portal rebuild, payment gateway</p>
              </div>
            </div>
            <div className="glow-rose flex min-h-[180px] flex-col justify-between rounded-card p-5 shadow-card">
              <span className="text-[13px] font-medium text-ink-2">Owed to you</span>
              <div>
                <div className="fig text-[36px] font-semibold leading-none tracking-[-0.03em]">₹2,36,000</div>
                <p className="mt-2 flex items-center gap-2 text-[13px] text-ink-2"><span className="tag-due inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium">Due 14 Dec</span>2 invoices</p>
              </div>
            </div>
            <div className="rounded-card bg-card p-5 shadow-card sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold">Billing schedule</span>
                <span className="text-[12px] text-muted">PROP/26-27/0001, accepted</span>
              </div>
              <ul className="mt-4 divide-y divide-line text-[13px]">
                {[
                  ['Deposit to start', '20%', '₹47,200', 'Sent', 'bg-mint-50 text-mint-ink'],
                  ['Design approved', '25%', '₹59,000', 'Issued', 'bg-lilac-50 text-lilac-ink'],
                  ['Website delivered', '55%', '₹1,29,800', 'Draft', 'bg-amber-50 text-amber-ink'],
                ].map(([l, s, a, st, t]) => (
                  <li key={l} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate font-medium">{l} <span className="font-normal text-muted">{s}</span></span>
                    <span className="fig text-ink-2">{a}</span>
                    <span className={`inline-flex h-6 w-16 items-center justify-center rounded-full text-[12px] font-medium ${t}`}>{st}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* The flow */}
        <section aria-label="How work moves through FreelanceOS" className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <ol className="flex flex-wrap items-center justify-center gap-2 rounded-frame bg-card p-4 shadow-card sm:p-5">
            {FLOW.map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className={`inline-flex h-10 items-center rounded-full px-4 text-sm font-medium ${i === FLOW.length - 1 ? 'btn-ink' : 'bg-sunken text-ink-2'}`}>{s}</span>
                {i < FLOW.length - 1 && <span aria-hidden="true" className="text-muted">→</span>}
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section id="features" aria-labelledby="features-h" className="mx-auto max-w-[1200px] scroll-mt-6 px-4 py-20 sm:px-6">
          <h2 id="features-h" className="max-w-[640px] text-[32px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">Everything a project needs, connected.</h2>
          <p className="mt-3 max-w-[600px] text-[16px] text-ink-2">Each step fills in the next. The accepted proposal becomes the agreement, the scope, the payment plan and the invoices.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="flex flex-col gap-3 rounded-card bg-card p-6 shadow-card">
                <span aria-hidden="true" className={`flex size-10 items-center justify-center rounded-full text-[17px] font-semibold ${f.tone}`}>{f.mark}</span>
                <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{f.title}</h3>
                <p className="text-[14px] leading-relaxed text-ink-2">{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Billing spotlight */}
        <section id="billing" aria-labelledby="billing-h" className="scroll-mt-6 bg-card">
          <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <div>
              <h2 id="billing-h" className="text-[32px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">Agreed once. Billed exactly.</h2>
              <ul className="mt-6 flex flex-col gap-4 text-[15px] text-ink-2">
                {[
                  ['One invoice per payment', 'A proposal paid 20% upfront and then by milestone becomes one draft invoice per payment, adding up exactly to what was agreed.'],
                  ['Changes billed too', 'An approved change request with a cost drafts its own invoice. Nothing agreed is forgotten.'],
                  ['Any currency', 'Price in rupees, dollars, euros and seven more. Switching currency converts the prices at today’s rate, which you can adjust.'],
                  ['Paid online, reconciled', 'Clients pay through Cashfree from their portal. Payments, tax withheld and credit notes keep every balance right.'],
                ].map(([t, b]) => (
                  <li key={t} className="flex gap-3">
                    <span aria-hidden="true" className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-mint-50 text-[12px] font-semibold text-mint-ink">✓</span>
                    <span><strong className="font-semibold text-ink">{t}.</strong> {b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div aria-hidden="true" className="rounded-frame bg-canvas p-4 sm:p-6">
              <div className="rounded-card bg-card p-5 shadow-card">
                <p className="text-[13px] text-muted">Price calculator</p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[13px]">
                  {['Hourly', 'By milestone', 'Fixed price'].map((m, i) => (
                    <span key={m} className={`rounded-full py-2 font-medium ${i === 1 ? 'btn-ink' : 'bg-sunken text-ink-2'}`}>{m}</span>
                  ))}
                </div>
                <ul className="mt-4 divide-y divide-line text-[13px]">
                  {[['Planning and design', '₹50,000'], ['Website', '₹1,20,000'], ['Payments and launch', '₹30,000']].map(([l, a]) => (
                    <li key={l} className="flex justify-between py-2.5"><span>{l}</span><span className="fig font-medium">{a}</span></li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center justify-between rounded-[14px] bg-sunken px-3.5 py-3 text-[14px]">
                  <span className="text-ink-2">Total before tax</span><span className="fig text-[18px] font-semibold">₹2,00,000</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Portal */}
        <section id="portal" aria-labelledby="portal-h" className="mx-auto max-w-[1200px] scroll-mt-6 px-4 py-20 sm:px-6">
          <div className="glow-lilac grid gap-8 rounded-frame p-8 sm:p-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 id="portal-h" className="text-[32px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">Your client sees what they need. Nothing else.</h2>
              <p className="mt-4 max-w-[620px] text-[16px] text-ink-2">
                Invite a contact and choose what they can do. They review and accept proposals, sign agreements, approve scope
                and changes, comment, download shared files and pay invoices, from a phone or a laptop. Internal notes and drafts
                stay internal.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard" className={ink}>Start your workspace</Link>
              <Link href="/portal/login" className={card}>Client sign in</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-4 border-t border-line px-4 py-8 text-[13px] text-muted sm:px-6">
        <span className="flex items-center gap-2"><span aria-hidden="true" className="btn-ink flex size-6 items-center justify-center rounded-full text-[11px] font-semibold">F</span>FreelanceOS</span>
        <span>Run your freelance business from first conversation to final payment.</span>
        <span className="ml-auto flex gap-4"><Link href="/login" className="hover:text-ink">Sign in</Link><Link href="/portal/login" className="hover:text-ink">Client portal</Link></span>
      </footer>
    </div>
  );
}
