# Deploying FreelanceOS

FreelanceOS is three pieces: the **web app** (Next.js), the **API** (NestJS, in a Docker image) and **Postgres**.
Uploaded files need **object storage**, and email needs an **SMTP** provider.

## What decides where things run

| Constraint | Why it matters |
|---|---|
| The API renders invoice, proposal and agreement PDFs with headless Chromium | Easy in a container, painful in serverless functions. The API runs as a container. |
| Files must outlive the server | Vercel, App Runner, Render and Fly have no lasting disk. Use `STORAGE_DRIVER=s3` (AWS S3 or Cloudflare R2). |
| Email, invoice reminders and data retention run on timers in the API | Fine on an always-on container. Where CPU sleeps between requests (App Runner) or the API is scaled to several copies, set `EMAIL_WORKER=off` and call the jobs endpoint on a schedule. |
| Login refresh cookies are `SameSite=Strict` | The browser must see the web app and the API as the same site. Either put them on one domain (`app.example.com` and `api.example.com`) or proxy the API through the web app at `/api`. |

## Recommended setups

Prices are rough monthly figures for a single freelancer or small studio. Check each provider's pricing page before you commit.

### A. Start small: Vercel + a container host + Neon (about $0–25 a month, plus Vercel Pro for commercial use)

- **Web:** Vercel. Hobby is free but only for non-commercial use; Pro is $20 per member.
- **API:** Render, Railway or Fly.io, from this repository's Dockerfile. Give it **at least 1 GB of memory** for Chromium.
  These platforms keep the process running, so leave `EMAIL_WORKER=on` and you need no scheduler.
- **Database:** Neon Postgres. The free tier holds 0.5 GB, plenty to start; you can add it from the Vercel marketplace.
- **Files:** Cloudflare R2. 10 GB is free and there are no egress fees.
- **Email:** Amazon SES, Resend or Postmark over SMTP.

### B. AWS: Vercel (or Amplify) + App Runner + RDS + S3 (about $30–60 a month)

- **API:** App Runner from the image in ECR, with 1 vCPU and 2 GB. It provides HTTPS and a load balancer.
  Give the service an IAM role that can read and write the bucket, and leave the S3 keys empty.
- **Database:** RDS for PostgreSQL 16 on `db.t4g.micro`, with automated backups on. App Runner reaches it through a VPC connector.
- **Files:** a private S3 bucket with Block Public Access on.
- **Email:** SES (verify the sending domain and request production access).
- **Background jobs:** App Runner only gives CPU while serving requests, so set `EMAIL_WORKER=off` and `CRON_SECRET`. Then either:
  - use Vercel Cron, which needs Vercel Pro for per-minute runs; `apps/web/vercel.json` already holds the schedules; or
  - use EventBridge Scheduler with an API destination that posts to `/internal/jobs/<job>` with `Authorization: Bearer <CRON_SECRET>`.

  The schedules are: `outbox` every minute, `reminders` hourly, `retention` daily.
- If you'd rather not run a scheduler, use **ECS Fargate** instead (always on, about $18 for 1 GB), but it needs a load balancer (about $16).

## Step by step (setup A; B differs only where noted)

1. **Database.** Create a Neon project in a region near you (Mumbai is `ap-south-1`) and copy two connection strings:
   - the **pooled** one, which becomes the API's `DATABASE_URL`, with `?sslmode=require&pgbouncer=true&connection_limit=5` added;
   - the **direct** one, used only to run migrations.
2. **Bucket.** For R2: create a bucket, then an API token with *Object Read & Write* on that bucket. Note the account endpoint.
3. **API.** Create a web service from the repository's `apps/api/Dockerfile`, with the repository root as the build context. Set:

   ```
   NODE_ENV=production
   DATABASE_URL=<pooled url>
   JWT_ACCESS_SECRET=<openssl rand -base64 48>
   SECRETS_KEY=<openssl rand -base64 32>        # keep a copy with your backups
   WEB_ORIGIN=https://<your web address>
   API_PUBLIC_URL=https://<the API's own public address>   # Cashfree webhooks
   STORAGE_DRIVER=s3
   S3_BUCKET=freelanceos-files
   S3_REGION=auto                                  # AWS: your region
   S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com   # AWS: leave empty
   S3_ACCESS_KEY_ID=...  S3_SECRET_ACCESS_KEY=...  # AWS: leave empty and use the IAM role
   EMAIL_PROVIDER=smtp
   SMTP_URL=smtps://user:pass@email-smtp.ap-south-1.amazonaws.com:465
   EMAIL_FROM="Your Studio <billing@yourdomain.com>"
   TRUST_PROXY=2               # platform load balancer + the web app's /api proxy
   COOKIE_PATH_PREFIX=/api     # only with the /api proxy
   ```

   **A dev or staging server without email.** Leave `EMAIL_PROVIDER` unset (emails are only logged) and set
   `DEV_EMAIL_LINKS=on`: "Forgot password" then goes straight to choosing a new password, and portal invitations show
   their link to copy. Anyone who knows an address can then reset its password, so use it only on a private server,
   never with real clients. It is refused when `EMAIL_PROVIDER=smtp`, and the API logs a warning at start.

   **Meetings (optional).** To transcribe recorded or uploaded calls, set `ELEVENLABS_API_KEY` (ElevenLabs Scribe, with
   speaker separation; `ELEVENLABS_STT_MODEL` defaults to `scribe_v3`). To have AI draft a requirements document and a
   pricing breakdown from a transcript, set `ANTHROPIC_API_KEY` (`AI_MODEL` defaults to `claude-opus-5-5`). Allow
   outbound HTTPS to `api.elevenlabs.io` and `api.anthropic.com`. Without them, meetings still work by pasting a
   transcript, and drafting is switched off. Recordings are stored with your other files, up to `MAX_MEETING_MB`
   (default 200) each; a one-hour browser recording is about 20 MB. When a recording includes a call's tab audio, your
   microphone and the call are kept on separate channels and sent with ElevenLabs' multichannel option, so your voice
   is never confused with the client's. ElevenLabs bills each channel for the full length, so those recordings cost
   about twice as much to transcribe. Telling the app how many people spoke is passed on to help diarisation. The transcript and the recording go to those two
   providers, so tell clients, and the recorder asks for everyone's consent before it starts. Long uploads need the
   shared-domain setup in step 5 rather than the Vercel proxy.

   Changing a proposal's or estimate's currency offers to convert its prices at today's rate, which the API fetches
   from `open.er-api.com` (no key; cached for six hours). Allow outbound HTTPS to it, or set `FX_API_URL` to another
   provider with the same response shape. If no rate can be fetched, people type the rate themselves.

   Health check path: `/health/ready`. Run migrations once before the first start, with the **direct** URL:
   `DATABASE_URL=<direct url> pnpm --filter @freelanceos/api exec prisma migrate deploy`. Alternatively, start one instance with `RUN_MIGRATIONS=1`.
4. **Web on Vercel.** Import the repository and set the Root Directory to `apps/web`; Vercel detects pnpm and Next.js. Set:

   ```
   NEXT_PUBLIC_API_URL=/api
   API_ORIGIN=https://<the API's address>
   CRON_SECRET=<same as the API's, only for setup B>
   ```

   Then `/api/*` is forwarded to the API, and the browser only ever talks to your web address.
5. **Domain (optional, recommended).** Point `app.yourdomain.com` at Vercel. If you also point `api.yourdomain.com` at the API, you can drop the proxy:
   - API: `COOKIE_PATH_PREFIX=` (empty) and `TRUST_PROXY=1`;
   - web: `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`, and remove `API_ORIGIN`.
6. **First sign-in.** Open the web address. The first visit creates the owner account and workspace.
7. **Backups.** Neon and RDS keep point-in-time backups; check the retention period on your plan. Keep `SECRETS_KEY` somewhere safe, and see `docs/operations.md`.

## Checks after deploying

- `GET <api>/health/ready` returns `"status":"ok"`, which means the database and the bucket are both reachable.
- Sign in, then reload the page: you stay signed in, which proves the refresh cookie works.
- Upload a document and download it, which proves the bucket works.
- Download an invoice PDF, which proves Chromium works.
- Setup B: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" <api>/internal/jobs/outbox` returns `{"job":"outbox",...}`.

## Limits to know

- **Uploads through the `/api` proxy.** Vercel limits request bodies on its functions (4.5 MB). Proxied rewrites to an external API have been fine in testing, but if large uploads fail on your plan, use the shared-domain setup in step 5 so uploads go straight to the API.
- **Several API copies.** Run the timers in one place only: either one copy with `EMAIL_WORKER=on`, or all copies with it off plus a scheduler. Every job is safe to run twice.
- **Rate limits** are kept in memory for each API copy. That's fine for one or two copies; a shared store is future work.
