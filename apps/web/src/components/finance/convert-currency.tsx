'use client';

import { convertDecimal, parseMoney, parseRate } from '@freelanceos/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Dialog, Field, Input } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';

interface FxRate { from: string; to: string; rate: string; asOf: string; source: string }

/**
 * Changing currency on something already priced: convert the prices at today's rate (editable), or keep the numbers
 * and only change the currency. `sample` is one price shown before and after, so the effect is clear.
 */
export function ConvertCurrencyDialog({ from, to, sample, onConvert, onKeepNumbers, onCancel }: {
  from: string; to: string; sample?: string;
  onConvert: (convert: (value: string) => string) => void; onKeepNumbers: () => void; onCancel: () => void;
}) {
  const q = useQuery({ queryKey: ['fx', from, to], queryFn: () => api<FxRate>('/fx/rate', { query: { from, to } }), retry: false, staleTime: 60 * 60_000 });
  const [rate, setRate] = useState('');
  const [whole, setWhole] = useState(true);
  useEffect(() => { if (q.data && !rate) setRate(q.data.rate); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  let valid = false;
  try { parseRate(rate); valid = true; } catch { /* not yet a rate */ }
  const conv = (v: string) => convertDecimal(v, from, to, rate.trim(), { whole });
  const show = (v: string, c: string) => { try { return fmtMoney({ amountMinor: parseMoney(v, c).amountMinor.toString(), currency: c }); } catch { return v; } };
  const unavailable = q.error instanceof ApiError ? q.error.message : q.error ? 'Today’s rate could not be fetched.' : null;
  return (
    <Dialog open onClose={onCancel} title={`Change prices to ${to}?`}
      footer={<><Button onClick={onCancel}>Cancel</Button><Button onClick={onKeepNumbers}>Keep the numbers</Button><Button variant="primary" disabled={!valid} onClick={() => onConvert(conv)}>Convert prices</Button></>}>
      <div className="grid gap-4">
        <p className="text-ink-2">Prices here are in {from}. Convert them to {to} at an exchange rate, or keep the same numbers and only change the currency.</p>
        <Field label={`Exchange rate: 1 ${from} in ${to}`} hint={q.isLoading ? 'Fetching today’s rate…' : q.data ? `Today’s rate from ${q.data.source}, ${fmtDate(q.data.asOf)}. Edit it to use your own.` : `${unavailable ?? ''} Enter the rate you want to use.`.trim()}>
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))} placeholder={q.isLoading ? '…' : 'e.g. 83.25'} className="text-right" />}
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} className="size-4 accent-[var(--ink)]" />Round to whole {to}</label>
        {sample && valid && <p className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-sm" aria-live="polite">For example, {show(sample, from)} becomes <strong>{show(conv(sample), to)}</strong>.</p>}
      </div>
    </Dialog>
  );
}
