import { describe, expect, it } from 'vitest';
import { convertDecimal, convertMoney, parseRate } from './fx';
import { parseMoney, toDecimalString } from './money';

describe('currency conversion', () => {
  it('converts exactly at a decimal rate, rounding to the target minor unit', () => {
    expect(toDecimalString(convertMoney(parseMoney('45', 'USD'), '83.2516', 'INR'))).toBe('3746.32');
    expect(toDecimalString(convertMoney(parseMoney('1000', 'INR'), '0.012011', 'USD'))).toBe('12.01');
  });
  it('handles currencies with 0 and 3 decimals', () => {
    expect(toDecimalString(convertMoney(parseMoney('10.50', 'USD'), '151.2', 'JPY'))).toBe('1588');
    expect(toDecimalString(convertMoney(parseMoney('100', 'USD'), '0.30712', 'KWD'))).toBe('30.712');
  });
  it('can round to whole units', () => {
    expect(convertDecimal('45', 'USD', 'INR', '83.2516', { whole: true })).toBe('3746');
    expect(convertDecimal('120000', 'INR', 'USD', '0.012011', { whole: true })).toBe('1441');
  });
  it('leaves blanks and non-amounts alone and refuses bad rates', () => {
    expect(convertDecimal('', 'USD', 'INR', '83')).toBe('');
    expect(convertDecimal('abc', 'USD', 'INR', '83')).toBe('abc');
    expect(() => parseRate('0')).toThrow();
    expect(() => parseRate('-1')).toThrow();
  });
});
