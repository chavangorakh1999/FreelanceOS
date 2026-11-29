import { Controller, Headers, HttpCode, Inject, NotFoundException, Param, Post, UnauthorizedException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from './common/auth';
import { ENV } from './config/config.module';
import type { Env } from './config/env';
import { OutboxService } from './notifications/outbox.worker';
import { RetentionService } from './privacy/privacy.service';

const JOBS = ['outbox', 'reminders', 'retention'] as const;
type Job = (typeof JOBS)[number];
const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Background work on a schedule, for hosts that do not keep a process running (Vercel, Lambda) or when several API
 * copies run and only one should do it. Set EMAIL_WORKER=off and CRON_SECRET, then have a scheduler POST:
 *   /internal/jobs/outbox     every minute (sends queued email)
 *   /internal/jobs/reminders  every hour   (invoice due and overdue reminders)
 *   /internal/jobs/retention  once a day   (purges data past its retention period)
 * with "Authorization: Bearer <CRON_SECRET>". Every job is safe to run twice. Without CRON_SECRET the route does not exist.
 */
@Public()
@SkipThrottle()
@Controller('internal/jobs')
export class JobsController {
  constructor(@Inject(ENV) private readonly env: Env, private readonly outbox: OutboxService, private readonly retention: RetentionService) {}

  @HttpCode(200)
  @Post(':job')
  async run(@Param('job') job: string, @Headers('authorization') auth: string | undefined) {
    const secret = this.env.cronSecret;
    if (!secret || !JOBS.includes(job as Job)) throw new NotFoundException();
    if (!auth || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`))) throw new UnauthorizedException();
    const started = Date.now();
    const result = job === 'outbox' ? await this.outbox.processDue() : job === 'reminders' ? { created: await this.outbox.scheduleInvoiceReminders() } : await this.retention.purge();
    return { job, ms: Date.now() - started, result };
  }
}
