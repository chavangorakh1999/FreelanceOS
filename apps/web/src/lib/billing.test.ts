import { describe, expect, it } from 'vitest';
import { billingLabel, suits } from './billing';

describe('billing types', () => {
  it('matches templates to the project the same way the API picks them', () => {
    expect(suits('MILESTONE', 'MILESTONE')).toBe(true);
    expect(suits('MILESTONE', 'FIXED')).toBe(false);
    expect(suits('HOURLY', 'TIME_AND_MATERIALS')).toBe(true);
    expect(suits(null, 'RETAINER')).toBe(true); // no type yet: every template suits
  });
  it('names each type in plain words', () => {
    expect(billingLabel('RETAINER')).toBe('Monthly retainer');
    expect(billingLabel(null)).toBe('Not set');
  });
});
