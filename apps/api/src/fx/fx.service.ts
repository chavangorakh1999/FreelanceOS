import { Injectable } from '@nestjs/common';
import { CURRENCY_EXPONENTS } from '@freelanceos/shared';
import { DomainError } from '../common/errors';

interface Table { base: string; rates: Record<string, number>; asOf: string; fetchedAt: number }
const TTL = 6 * 60 * 60_000; // providers publish once a day; six hours keeps it fresh without calling per request

/**
 * Today's exchange rates, for converting prices when a proposal or estimate changes currency. A rate is only ever a
 * suggestion the person confirms or edits; nothing already issued is ever converted.
 * Source: the open ExchangeRate-API endpoint (no key, daily rates). FX_API_URL can point at another provider with the
 * same response shape (`{ result, rates, time_last_update_utc }`) or at a local stand-in in tests.
 */
@Injectable()
export class FxService {
  private cache = new Map<string, Table>();
  private readonly base = (process.env.FX_API_URL ?? 'https://open.er-api.com/v6/latest').replace(/\/$/, '');

  async rate(from: string, to: string) {
    for (const c of [from, to]) if (CURRENCY_EXPONENTS[c] === undefined) throw new DomainError('UNSUPPORTED_CURRENCY', `${c} is not a supported currency`, 422);
    if (from === to) return { from, to, rate: '1', asOf: new Date().toISOString(), source: 'same currency' };
    const t = await this.table(from);
    const r = t.rates[to];
    if (!r || !Number.isFinite(r) || r <= 0) throw new DomainError('FX_UNAVAILABLE', `No exchange rate from ${from} to ${to} today. Enter one yourself.`, 503);
    // Six significant digits is plenty for pricing and keeps the number readable.
    return { from, to, rate: trim(r.toPrecision(6)), asOf: t.asOf, source: new URL(this.base).host };
  }

  private async table(base: string): Promise<Table> {
    const hit = this.cache.get(base);
    if (hit && Date.now() - hit.fetchedAt < TTL) return hit;
    try {
      const res = await fetch(`${this.base}/${encodeURIComponent(base)}`, { signal: AbortSignal.timeout(8_000), headers: { Accept: 'application/json' } });
      const data = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
      if (!res.ok || data.result !== 'success' || !data.rates) throw new Error('bad response');
      const t: Table = { base, rates: data.rates, asOf: data.time_last_update_utc ? new Date(data.time_last_update_utc).toISOString() : new Date().toISOString(), fetchedAt: Date.now() };
      this.cache.set(base, t);
      return t;
    } catch {
      if (hit) return hit; // yesterday's rate beats none
      throw new DomainError('FX_UNAVAILABLE', 'Exchange rates could not be fetched right now. Enter the rate yourself.', 503);
    }
  }
}

/** "83.2516" stays, "83.2500" → "83.25", "1.00000" → "1"; never exponent notation. */
function trim(s: string) {
  const n = s.includes('e') ? Number(s).toFixed(12) : s;
  return n.includes('.') ? n.replace(/0+$/, '').replace(/\.$/, '') : n;
}
