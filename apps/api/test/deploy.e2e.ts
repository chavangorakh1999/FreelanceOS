import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { S3Storage } from '../src/library/storage';
import { createHarness, Harness, setupOwner } from './harness';

const BASE = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'x'.repeat(32) };

describe('production configuration', () => {
  it('refuses to start in production without a secrets key or an https web address', () => {
    expect(() => loadEnv({ ...BASE, NODE_ENV: 'production', WEB_ORIGIN: 'https://app.example.com' })).toThrow(/SECRETS_KEY/);
    expect(() => loadEnv({ ...BASE, NODE_ENV: 'production', SECRETS_KEY: 'k', WEB_ORIGIN: 'http://app.example.com' })).toThrow(/WEB_ORIGIN/);
    expect(() => loadEnv({ ...BASE, NODE_ENV: 'production', SECRETS_KEY: 'k', WEB_ORIGIN: 'https://app.example.com', CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
    expect(loadEnv({ ...BASE, NODE_ENV: 'production', SECRETS_KEY: 'k', WEB_ORIGIN: 'https://app.example.com' }).nodeEnv).toBe('production');
  });
  it('needs a bucket for S3 storage and reads the proxy and cookie settings', () => {
    // Email links on screen: by default only outside production; a deployed dev server opts in; never with a mailer.
    const prod = { ...BASE, NODE_ENV: 'production', SECRETS_KEY: 'k', WEB_ORIGIN: 'https://app.example.com' };
    expect(loadEnv({ ...BASE, NODE_ENV: 'development' }).devEmailLinks).toBe(true);
    expect(loadEnv(prod).devEmailLinks).toBe(false);
    expect(loadEnv({ ...prod, DEV_EMAIL_LINKS: 'on' }).devEmailLinks).toBe(true);
    expect(loadEnv({ ...BASE, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://x' }).devEmailLinks).toBe(false);
    expect(() => loadEnv({ ...prod, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://x', DEV_EMAIL_LINKS: 'on' })).toThrow(/DEV_EMAIL_LINKS/);
    expect(() => loadEnv({ ...BASE, STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET/);
    const e = loadEnv({ ...BASE, STORAGE_DRIVER: 's3', S3_BUCKET: 'files', S3_ENDPOINT: 'https://acct.r2.cloudflarestorage.com', TRUST_PROXY: '2', COOKIE_PATH_PREFIX: '/api/' });
    expect(e).toMatchObject({ storageDriver: 's3', s3: { bucket: 'files', region: 'auto' }, trustProxy: 2, cookiePathPrefix: '/api' });
  });
});

/** A minimal S3 stand-in (path-style PUT/GET/HEAD), enough to run the real SDK against. */
function fakeS3() {
  const objects = new Map<string, Buffer>();
  const seen: { method: string; url: string; headers: Record<string, unknown> }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = decodeURIComponent((req.url ?? '').split('?')[0]!);
      seen.push({ method: req.method!, url, headers: req.headers });
      if (req.method === 'HEAD' && (url === '/files' || url === '/files/')) { res.writeHead(200).end(); return; }
      if (req.method === 'PUT') {
        if (req.headers['if-none-match'] === '*' && objects.has(url)) { res.writeHead(412).end(); return; }
        objects.set(url, Buffer.concat(chunks)); res.writeHead(200, { ETag: '"1"' }).end(); return;
      }
      if (req.method === 'GET' && objects.has(url)) { const b = objects.get(url)!; res.writeHead(200, { 'Content-Length': b.length }).end(b); return; }
      res.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code></Error>');
    });
  });
  return { server, objects, seen };
}

describe('S3-compatible storage', () => {
  let s3: ReturnType<typeof fakeS3>;
  let store: S3Storage;
  beforeAll(async () => {
    s3 = fakeS3();
    await new Promise<void>((r) => s3.server.listen(0, '127.0.0.1', r));
    store = new S3Storage({ bucket: 'files', region: 'auto', endpoint: `http://127.0.0.1:${(s3.server.address() as AddressInfo).port}`, prefix: 'prod/', accessKeyId: 'k', secretAccessKey: 's' });
  });
  afterAll(() => new Promise<void>((r) => (s3.server as Server).close(() => r())));

  it('stores and reads back bytes under the prefix, never overwrites a version, and rejects odd keys', async () => {
    await store.probe();
    await store.put('ws1/doc/v1', Buffer.from('hello'));
    expect(s3.objects.get('/files/prod/ws1/doc/v1')?.toString()).toBe('hello');
    expect((await store.get('ws1/doc/v1')).toString()).toBe('hello');
    await expect(store.put('ws1/doc/v1', Buffer.from('again'))).rejects.toThrow();
    expect((await store.get('ws1/doc/v1')).toString()).toBe('hello');
    await expect(store.put('../escape', Buffer.from('x'))).rejects.toThrow(/invalid storage key/);
    expect(s3.seen.find((r) => r.method === 'PUT')!.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /); // signed requests
  });
});

describe('scheduled jobs and proxied cookies', () => {
  let h: Harness;
  beforeAll(async () => {
    process.env.CRON_SECRET = 'a-cron-secret-of-24-chars-or-more';
    process.env.COOKIE_PATH_PREFIX = '/api';
    h = await createHarness(); await h.reset();
  });
  afterAll(async () => { delete process.env.CRON_SECRET; delete process.env.COOKIE_PATH_PREFIX; await h.close(); });

  it('runs a job only with the scheduler secret', async () => {
    await h.http().post('/internal/jobs/outbox').expect(401);
    await h.http().post('/internal/jobs/outbox').set('Authorization', 'Bearer wrong').expect(401);
    await h.http().post('/internal/jobs/nope').set('Authorization', 'Bearer a-cron-secret-of-24-chars-or-more').expect(404);
    for (const job of ['outbox', 'reminders', 'retention']) {
      const r = (await h.http().post(`/internal/jobs/${job}`).set('Authorization', 'Bearer a-cron-secret-of-24-chars-or-more').expect(200)).body;
      expect(r).toMatchObject({ job });
    }
  });

  it('scopes the refresh cookie under the proxy path, so the browser sends it to /api/auth/refresh', async () => {
    const { cookie } = await setupOwner(h);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });
});
