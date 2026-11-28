'use client';

import { Banknote, ChevronDown, Clock, FolderPlus, Funnel, Plus, Receipt, UserPlus, Wallet, type LucideIcon } from 'lucide-react';
import { LogTimeDialog } from './log-time-dialog';
import { ExpenseDialog } from './expenses/expense-dialog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { btnPrimary } from './ui';

/** PRD §7.2 quick actions: start any of the core records from anywhere. */
// Proposals, agreements, invoices and files are created inside a project, where the project is already known.
// Plus the everyday actions that should never need finding a project first: hours, an invoice, a payment.
const ITEMS: { label: string; hint: string; href?: string; icon: LucideIcon }[] = [
  { label: 'Lead', hint: 'A possible piece of work', href: '/engagements?new=1', icon: Funnel },
  { label: 'Project', hint: 'Proposal, agreement, delivery and billing in one place', href: '/projects?new=1', icon: FolderPlus },
  { label: 'Log time', hint: 'Hours on a project, or start the timer', icon: Clock },
  { label: 'Invoice', hint: 'Bill a client', href: '/finance?tab=invoices&new=1', icon: Receipt },
  { label: 'Record payment', hint: 'Money that arrived', href: '/finance?pay=1', icon: Banknote },
  { label: 'Expense', hint: 'Money spent, on a project or the business', icon: Wallet },
  { label: 'Client', hint: 'A company or person you work with', href: '/clients?new=1', icon: UserPlus },
];

export function CreateMenu() {
  const [open, setOpen] = useState(false);
  const [logging, setLogging] = useState(false);
  const [spending, setSpending] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${btnPrimary} h-9 px-3.5`}>
        <Plus size={16} strokeWidth={2.25} aria-hidden="true" />Create<ChevronDown size={14} aria-hidden="true" className="-mr-1 opacity-70" />
      </button>
      {open && (
        <ul role="menu" aria-label="Create" className="absolute right-0 top-full z-[100] mt-2 w-72 rounded-card border border-line bg-card p-1.5 shadow-[var(--cast-stock-lift)]">
          {ITEMS.map(({ label, hint, href, icon: Icon }) => (
            <li key={label} role="none">
              {href ? (
                <Link role="menuitem" href={href} onClick={() => setOpen(false)} className="flex items-start gap-3 rounded-control px-3 py-2.5 hover:bg-paper-2 focus-visible:bg-paper-2">
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-2" />
                  <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-[13px] text-muted">{hint}</span></span>
                </Link>
              ) : (
                <button type="button" role="menuitem" onClick={() => { setOpen(false); if (label === 'Expense') setSpending(true); else setLogging(true); }} className="flex w-full items-start gap-3 rounded-control px-3 py-2.5 text-left hover:bg-paper-2 focus-visible:bg-paper-2">
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-2" />
                  <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-[13px] text-muted">{hint}</span></span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <LogTimeDialog open={logging} onClose={() => setLogging(false)} />
      {spending && <ExpenseDialog open onClose={() => setSpending(false)} />}
    </div>
  );
}
