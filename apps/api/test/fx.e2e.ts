import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createHarness, Harness, setupOwner } from './harness';

describe('exchange rates for converting prices', () => {
  let h: Harness;
  let token: string;
  let server: Server;
  let calls = 0;
  let down = false;
  beforeAll(async () => {
    // A stand-in for the rate provider, with the same response shape.
    server = createServer((req, res) => {
      calls++;
      const base = (req.url ?? '').split('/').pop();
      if (down) { res.writeHead(500); return res.end('{}'); }
      const rates: Record<string, Record<string, number>> = { USD: { USD: 1, INR: 83.251634, EUR: 0.92, KWD: 0.30712 }, INR: { INR: 1, USD: 0.0120118 } };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(rates[base!] ? { result: 'success', rates: rates[base!], time_last_update_utc: 'Tue, 08 Dec 2026 00:00:01 +0000' } : { result: 'error' }));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.FX_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v6/latest`;
    h = await createHarness();
  });
  afterAll(async () => { await h.close(); server.close(); delete process.env.FX_API_URL; });
  beforeEach(async () => { await h.reset(); ({ token } = await setupOwner(h)); });

  const rate = (q: string) => h.http().get(`/fx/rate?${q}`).set(bearer(token));

  it('gives today’s rate to six significant digits, cached per base currency', async () => {
    const before = calls;
    expect((await rate('from=USD&to=INR').expect(200)).body).toEqual({ from: 'USD', to: 'INR', rate: '83.2516', asOf: '2026-12-08T00:00:01.000Z', source: expect.stringContaining('127.0.0.1') });
    expect((await rate('from=USD&to=KWD').expect(200)).body.rate).toBe('0.30712');
    expect((await rate('from=INR&to=USD').expect(200)).body.rate).toBe('0.0120118');
    expect(calls - before).toBe(2); // USD fetched once, INR once
    expect((await rate('from=INR&to=INR').expect(200)).body.rate).toBe('1');
  });

  it('refuses unsupported currencies and needs a signed-in user', async () => {
    expect((await rate('from=USD&to=XYZ').expect(422)).body.error.code).toBe('UNSUPPORTED_CURRENCY');
    await rate('from=usd&to=INR').expect(400);
    await h.http().get('/fx/rate?from=USD&to=INR').expect(401);
  });

  it('says plainly when no rate is available, so the person can type one', async () => {
    expect((await rate('from=USD&to=AED').expect(503)).body.error.code).toBe('FX_UNAVAILABLE'); // provider has no AED here
    down = true;
    try {
      expect((await rate('from=EUR&to=USD').expect(503)).body.error.code).toBe('FX_UNAVAILABLE');
      // An earlier table is still used when the provider is down.
      expect((await rate('from=USD&to=EUR').expect(200)).body.rate).toBe('0.92');
    } finally { down = false; }
  });
});
