import { timingSafeEqual, createHash } from 'node:crypto';

/**
 * Vercel Cron → API background jobs. Vercel calls GET /cron/<job> with "Authorization: Bearer $CRON_SECRET" (when that
 * variable is set on the project); this forwards to the API's POST /internal/jobs/<job> with the same secret.
 * Only needed when the API cannot run its own timers (App Runner, serverless). Schedules live in vercel.json.
 */
export const dynamic = 'force-dynamic';
const JOBS = new Set(['outbox', 'reminders', 'retention']);
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export async function GET(req: Request, ctx: { params: Promise<{ job: string }> }) {
  const { job } = await ctx.params;
  const secret = process.env.CRON_SECRET;
  const api = process.env.API_ORIGIN?.replace(/\/$/, '');
  if (!secret || !api || !JOBS.has(job)) return new Response('Not found', { status: 404 });
  if (!same(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return new Response('Unauthorized', { status: 401 });
  const r = await fetch(`${api}/internal/jobs/${job}`, { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store' });
  return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json' } });
}
