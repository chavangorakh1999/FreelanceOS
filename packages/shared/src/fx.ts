import { currencyExponent, divRound, money, Money, parseMoney, toDecimalString } from './money';

/** A positive exchange rate as a decimal string ("83.2516"), held as an exact fraction. */
export function parseRate(rate: string): { num: bigint; den: bigint } {
  const m = /^(\d+)(?:\.(\d{1,12}))?$/.exec(rate.trim());
  if (!m) throw new Error(`Invalid exchange rate: ${rate}`);
  const frac = m[2] ?? '';
  const num = BigInt(m[1]! + frac);
  if (num === 0n) throw new Error('Exchange rate must be above zero');
  return { num, den: 10n ** BigInt(frac.length) };
}

/**
 * Converts an amount at a rate (1 unit of `from` = `rate` units of `to`), without floats. Rounds half away from zero to
 * the target currency's minor unit, or to whole units with `whole` (tidier prices: ₹3,746 rather than ₹3,746.13).
 */
export function convertMoney(m: Money, rate: string, to: string, opts: { whole?: boolean } = {}): Money {
  const { num, den } = parseRate(rate);
  const fromExp = BigInt(currencyExponent(m.currency));
  const toExp = BigInt(currencyExponent(to));
  const minor = divRound(m.amountMinor * num * 10n ** toExp, den * 10n ** fromExp);
  if (!opts.whole) return money(minor, to);
  const unit = 10n ** toExp;
  return money(divRound(minor, unit) * unit, to);
}

/** The same for a decimal string typed in a form; anything that is not an amount comes back unchanged. */
export function convertDecimal(value: string, from: string, to: string, rate: string, opts: { whole?: boolean } = {}): string {
  if (!value.trim()) return value;
  try {
    const out = convertMoney(parseMoney(value, from), rate, to, opts);
    const s = toDecimalString(out);
    return opts.whole ? s.replace(/\.0+$/, '') : s;
  } catch {
    return value;
  }
}
