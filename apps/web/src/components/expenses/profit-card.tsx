'use client';

import { useQuery } from '@tanstack/react-query';
import { Card, ErrorNote } from '@/components/ui';
import { api, ProjectProfit } from '@/lib/api';
import { fmtMoney } from '@/lib/format';
import { hm } from '@/lib/time';

/** Is this project worth it? What clients paid (tax taken out), minus what it cost, and what that comes to per hour logged. */
export function ProfitCard({ projectId }: { projectId: string }) {
  const q = useQuery({ queryKey: ['profit', projectId], queryFn: () => api<ProjectProfit>(`/projects/${projectId}/profit`) });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return null;
  const { currencies, minutes } = q.data;
  if (currencies.length === 0) return null;
  return (
    <Card className="p-6" aria-labelledby="profit-h">
      <h2 id="profit-h" className="mb-1 text-[17px] font-semibold">Profit</h2>
      <p className="mb-4 text-[13px] text-muted">Money received, without the tax on it, minus expenses. {minutes > 0 ? `${hm(minutes)} logged.` : 'No hours logged yet.'}</p>
      {currencies.map((c) => {
        const loss = c.profit.amountMinor.startsWith('-');
        return (
          <dl key={c.currency} className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-6 gap-y-4 border-t border-line pt-4 first-of-type:border-t-0 first-of-type:pt-0">
            <Fig label="Invoiced" note="Before tax" value={fmtMoney(c.invoiced)} />
            <Fig label="Received" note="Before tax" value={fmtMoney(c.received)} />
            <Fig label="Expenses" note={c.unbilledExpenses.amountMinor !== '0' ? `${fmtMoney(c.unbilledExpenses)} still to bill` : undefined} value={fmtMoney(c.expenses)} />
            <Fig label={loss ? 'Loss' : 'Profit'} value={fmtMoney(c.profit)} tone={loss ? 'warn' : 'good'} />
            {c.perHour && <Fig label="Per hour logged" note="Profit ÷ hours" value={fmtMoney(c.perHour)} />}
          </dl>);
      })}
    </Card>
  );
}

function Fig({ label, note, value, tone }: { label: string; note?: string; value: string; tone?: 'good' | 'warn' }) {
  return (
    <div><dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`fig text-xl ${tone === 'good' ? 'text-ok-ink' : tone === 'warn' ? 'text-warn-ink' : ''}`}>{value}</dd>
      {note && <dd className="text-[12px] text-muted">{note}</dd>}</div>
  );
}
