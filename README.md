# FreelanceOS

All-in-one business management for independent freelancers — from first client conversation to final
payment, with a traceable record of what was promised, approved, delivered and paid.

Product requirements: [`docs/product-requirements.md`](docs/product-requirements.md) ·
Design system: [`docs/design-system.md`](docs/design-system.md) ·
Architecture notes: [`docs/architecture.md`](docs/architecture.md)

## Stack
Next.js + Tailwind (web) · NestJS modular monolith (API) · PostgreSQL + Prisma · pnpm workspaces · TypeScript

## Getting started

Requires Node 22+, pnpm 10+, and PostgreSQL 16 (`docker compose up -d` provides one).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # set JWT_ACCESS_SECRET to a long random string
cp apps/web/.env.example apps/web/.env.local
pnpm --filter @freelanceos/shared build      # the API consumes the compiled shared package
pnpm db:migrate                              # apply migrations, generate the Prisma client
```

Optional: to try Meetings, set `ELEVENLABS_API_KEY` (transcription) and `ANTHROPIC_API_KEY` (AI drafts) in `apps/api/.env`.
Without them the rest of the app works, and Meetings accepts a pasted transcript but cannot transcribe or draft.

Run the two apps in separate terminals:

```bash
pnpm dev:api    # http://localhost:4000
pnpm dev:web    # http://localhost:3000  → first visit shows workspace setup
```

## Checks

```bash
pnpm build && pnpm typecheck && pnpm test
ops/e2e/run.sh            # browser end-to-end checks over the built apps (see the script for its variables)
```

API tests are integration tests against a real PostgreSQL (migrations included). Point them at a throwaway
database with `TEST_DATABASE_URL`; tests wipe it between cases. ElevenLabs and Anthropic are replaced by a local fake
in tests, so no keys or network are needed.

**CI is switched off.** The workflow is still in `.github/workflows/ci.yml` (build, typecheck, tests, dependency audit,
end-to-end), but it is disabled in GitHub Actions, so nothing runs on push or pull request. Run the checks above before
merging. To turn it back on: Actions → CI → *Enable workflow*, or
`gh api -X PUT repos/<owner>/<repo>/actions/workflows/ci.yml/enable`.

## Status against the PRD roadmap

| Phase | Scope | State |
|---|---|---|
| 0 Foundation | monorepo, auth + workspace, migrations, audit foundation, design system + responsive shell, CI (workflow kept, currently disabled) | **done** (password reset needs email — pending) |
| 1 Client & sales | dashboard, clients + contacts, engagements + pipeline, activity | **done** (search/filter, board + list, stage history, interactions) |
| 2 Commercial docs | proposals + immutable versions, decisions, agreements + signature trail, templates, PDF | **done** (see gaps below) |
| 3 Delivery & scope | projects, scope versions/freeze, milestones, tasks + dependencies, change requests | **done** (see below) |
| 4 Finance | invoices, payments + allocations, credit notes — *calculation core already in `packages/shared`* | **done** (see below) |
| 5 Portal & comms | client portal, comments, email notifications | **done** (see below) |
| Docs & calendar | document library (PRD §7.11), calendar (§7.14) | **done** (see below) |
| Meetings | record or upload a meeting, transcript, AI requirements doc and proposal breakdown | **done** (see below) |
| 6 Hardening | security audit, performance, backup/restore, export/retention, monitoring, e2e | **done** (see below) |

### Phase 2 — what is and isn't there
Built: proposals (7 pricing models, sections, line items with server-computed totals, payment terms, share → lock,
negotiation versions, decisions recorded against the exact version, duplicate-as-replacement, expiry), agreements
(from an accepted proposal, clauses + ordered signers, send → lock with a SHA-256 fingerprint, manual signature
evidence, idempotent events, decline/void/expiry), starter templates, and PDFs for both.

Not yet: client-side acceptance and e-signature through the portal/provider (Phase 5 — until then the owner *records*
what the client told them, with channel and evidence), email delivery of shared documents, agreement amendments, version
comparison, a template editor UI, and stored documents (PDFs are generated on demand, not yet filed in a document library).

PDF generation needs Chromium. Set `CHROMIUM_PATH`, or run `pnpm --filter @freelanceos/api exec playwright-core install chromium`.

### Phase 3 — what is and isn't there
Built: projects created by an explicit action from an engagement / accepted proposal / signed agreement (the first scope
draft is seeded from the accepted proposal); versioned scope with review → approval → freeze and a delta view; milestones
with deliverables; tasks with dependencies (cycle-checked, start-blocking) in list and board views; change requests with an
impact assessment, both parties' decisions, a new scope version on approval, and an addendum gate before changed work begins.

**Decisions made (change them in one place if you disagree):**
- *Progress* has one definition: **completed tasks ÷ non-cancelled tasks**. Milestones are checkpoints with their own status
  and are never added in, so work is not counted twice (`packages/shared/src/projects.ts`).
- *Changes after signing:* the assessment records whether the signed agreement needs an **addendum**. If so, the change
  request stays blocked until you attest it is complete. The signed agreement itself is never edited.
- Starting delivery (`PLANNING → ACTIVE`) requires an approved scope; completing a project requires no open change requests.

Not yet: comments on tasks and scope (Phase 5, with the portal), client-side approval of scope and change requests (you record
what the client told you, with channel and evidence), the calendar, generated scope/change-proposal documents, amendment
documents (the addendum is attested, not authored), milestone acceptance records, and task assignment to other people.

### Phase 4 — what is and isn't there
Built: invoices (server-priced drafts, number reserved at issue, frozen once issued, void-if-untouched, credit notes,
explicit share-with-client, PDF); payments recorded idempotently and *reversed, never edited or deleted*; allocations
(one payment across many invoices, many payments on one invoice, same client + currency only); tax withheld by the payer
(TDS) as part of an allocation; balances and statuses always derived from the records; finance overview with receivables
ageing, per currency.

**Decisions made:**
- *Numbering* (PRD open #7): the number is reserved **at issue**, in the same transaction, so a failed issue never burns
  one. Default is a financial-year series (`INV/26-27/0042`, restarting each April); `workspace_settings` can switch to one
  continuous series, and change the prefix and padding. Numbers must run **in date order** (an invoice can't be dated
  before the latest one already issued in its series), as chronological numbering is commonly expected for tax invoices.
- *TDS* (PRD open #6): modelled as **withholding on an allocation**. It settles part of the invoice but is not cash from
  the payment, so a client paying ₹1,08,000 + ₹10,000 TDS clears a ₹1,18,000 invoice and the payment shows no leftover.
- *Reporting definitions* (PRD open #10) are fixed in `finance.service.ts`: **cash received** = payments in the period not
  reversed (not invoice value); **invoiced** = issued, non-void invoices in the period; **outstanding** = total − cash −
  withholding − credit notes, right now; **overdue** = the part of outstanding past its due date. Currencies are never
  added together.
- A reversed payment stops counting immediately; its record, and the history on every invoice it touched, stays.

**Not tax advice / not yet compliant:** line-level GST rates are supported, but the CGST/SGST/IGST split, SAC/HSN codes,
place of supply, e-invoicing/IRN, and TDS certificates are **not** implemented. Have invoices reviewed by a tax professional
before treating them as compliant (PRD open #6). The PDF carries a note saying so.

Not yet: expenses, retainers and service periods, recurring invoices, cross-currency allocation (refused — it needs a stated
exchange rate), refund records beyond reversal, payment-gateway collection, emailing invoices and receipts, a settings screen
for numbering (the columns exist), and the client-side view of shared invoices (Phase 5).

### Phase 5 — what is and isn't there

- **Email**: an `EmailProvider` adapter (SMTP via `SMTP_URL`, or a log provider in dev/tests). Emails are queued in a database outbox
  (`notification_deliveries`) with claim/lease, backoff (1m → 12h), a dead state the owner can see and retry in Settings. Emails are thin —
  no amounts or document content — and link behind sign-in. Owners and clients can switch categories off (invitations are always sent).
- **Client portal** (`/portal`): a separate identity from staff (own users, sessions, JWT audience and refresh cookie). Invitation links are
  single-use, hashed at rest and expire after 7 days. Access is per person: `VIEWER` (read-only + comment) or `APPROVER`, plus per-project
  grants. Removing access ends the person's session on their next request.
- **What a client can see** is only what the owner deliberately shared: non-draft proposal versions, sent agreements, client-visible projects
  they are granted, client-visible tasks only (never internal notes), scope versions put to them, shared change requests (without private
  risk notes) and shared invoices. Everything else is a 404.
- **Client actions** are recorded as the client's own act (`decidedByPortalUserId`, channel `PORTAL`, audit actor `CLIENT_CONTACT`): accept /
  decline / request changes on a proposal, sign an agreement (typed name, time, IP, user agent; in signing order), approve scope, decide and
  raise change requests.
- **Comments** on proposals, projects and change requests, append-only, each `INTERNAL` or `CLIENT_VISIBLE`.
- **Owner UI**: notifications centre with unread badge, "Client portal" card per client, share/visibility controls, comments, settings.

Not yet: magic-link sign-in, secure-link sharing without an account, a document library/file storage, email-event webhooks (bounces),
e-signature provider integration (portal signatures are typed-name evidence, not a qualified e-signature), calendar.

### Documents and calendar: what is and isn't there

- **Documents** (`/documents`, and a Documents tab on each client and project): upload, versions, links, client sharing and an access log.
  - **Storage:** files go to private storage behind a `FileStorage` adapter (local disk in `STORAGE_DIR`; an S3-compatible adapter fits the same interface) under random keys. Nothing is ever served from a public path.
  - **Upload checks:** the type is decided from the file's bytes (PDF, PNG, JPEG, WebP, Word/Excel/PowerPoint, text, CSV), within `MAX_UPLOAD_MB`. A malware-scanning hook (`UploadScanner`) is in place; the default accepts every file.
  - **Versions:** immutable (enforced by the database) and fingerprinted with SHA-256. Earlier versions stay downloadable.
  - **Links:** a document links to engagements, proposals, agreements, projects, change requests or invoices of its own client only (checked by the database too).
  - **Sharing:** an explicit, audited step. The client sees it in the portal under Documents, only if they can see a linked project, and always gets the current version.
  - **Access log:** every download, staff or client, is recorded and shown on the document.
- **Calendar** (`/calendar`): milestones, task deadlines, proposal expiry, invoice due dates and agreement signing deadlines.
  - Every event is read from the records, so the calendar can never disagree with them.
  - Month and agenda views, with filters by type and by project.
  - `.ics` export, with stable event IDs so a re-import updates instead of duplicating.

Not yet: in-browser document preview, an S3 adapter, a real malware scanner, templates for scope documents and client emails, saving generated PDFs into the library automatically, e-signature provider handoff.

### Meetings: what is and isn't there

- **Capture** (`/meetings`, also in the Create menu): record in the browser (microphone, and optionally the call's tab or
  window audio via screen share), upload an audio or video file, or paste a transcript. Recording asks the user to confirm
  everyone agreed to it. A meeting can be linked to a client, project or lead.
- **Transcription** with ElevenLabs Scribe (`scribe_v3` by default):
  - *Speakers:* when the call's audio is shared, your microphone and the call go on separate channels. Scribe transcribes
    them separately, and your voice is labelled "You". Otherwise Scribe works out who is speaking; an optional "How many
    people spoke?" hint helps.
  - *Editing:* speakers can be renamed, and clicking a timestamp plays the audio from there.
- **AI drafts** with Claude, each editable and re-draftable:
  - *Requirements doc:* goals, prioritised requirements with quotes from the transcript, decisions, open questions,
    action items and risks. PDF preview and Markdown copy.
  - *Proposal breakdown:* line items in hours (never money), a suggested pricing model, assumptions, exclusions and
    questions for the client, with a button to open it in the pricing calculator.
  - *Review:* drafts are suggestions for a person to check. Nothing goes to a client automatically.
- **Setup:** `ELEVENLABS_API_KEY` and `ANTHROPIC_API_KEY` on the API (see `apps/api/.env.example`). Each part switches off
  cleanly without its key. Recordings use the same private storage as documents, limited by `MAX_MEETING_MB` (200).
- **Cost:** roughly $0.20 per hour of audio for Scribe (about double for a split-channel recording, as each channel is
  billed), plus about $0.45 of Claude for both drafts of an hour-long meeting. Check current provider prices.

Not yet: importing transcript files (VTT/SRT/DOCX) or Zoom's per-participant audio, automatic import from Zoom, Meet or
Teams, live transcription during the call, and a warning that phone browsers stop recording when the screen locks.

### Phase 6: hardening

| Area | What exists | Read |
|---|---|---|
| Security audit | a test suite generated from all 181 API routes: no session, forged token, wrong audience (staff vs portal), and another workspace given real ids. Every route is refused and nothing changes. Security headers on API and web. Dependency audit clean (the CI gate is disabled for now: run `pnpm audit --prod`) | `docs/security.md` |
| Performance | 23 endpoints benchmarked at about 125,000 rows (5x a heavy workspace): all under 500 ms p95. Finance totals and balance views moved into SQL, calendar bounded, gzip, date indexes | `docs/performance.md` |
| Backup and restore | `ops/backup.sh`, `ops/restore.sh` (refuses damaged backups and non-empty targets), `ops/verify-restore.sh` (row counts, content fingerprints of money and approval tables, triggers, files). Verified on 125,127 rows and 1,500 files | `docs/operations.md` |
| Export and retention | owner-only workspace and client JSON exports (no secrets), contact erasure that keeps legal records, daily retention purge | `docs/operations.md` |
| Monitoring | request ids, JSON access logs without personal data, `/health/live`, `/health/ready` (database, storage, email backlog), token-protected `/metrics` | `docs/operations.md` |
| End-to-end | `ops/e2e/run.sh`: browser checks over the built apps, including the full meetings flow. Run locally (CI disabled) | `ops/e2e/` |

Still open before inviting staff collaborators: per-role permissions, optimistic concurrency on drafts, a script-src CSP with nonces,
a real malware scanner and an S3 storage adapter (all listed in `docs/security.md`).

## Open product decisions
Carried over from PRD §20 — notably e-signature provider, email provider, GST/TDS invoice rules and invoice
numbering scope (financial-year numbering is the current default, configurable in `workspace_settings`).

## Deploying

Vercel for the web app, a container for the API, Neon or RDS for Postgres, R2 or S3 for files: see [docs/deploy.md](docs/deploy.md).
