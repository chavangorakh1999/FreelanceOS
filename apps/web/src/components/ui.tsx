'use client';

import { PanelRight, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef } from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** One recipe for every button-shaped thing, including links: a 40px pill (design system: Button). */
export const btnBase = 'inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-[18px] text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45';
export const btnPrimary = `btn-ink ${btnBase}`;
export const btnSecondary = `btn-card ${btnBase}`;

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' };
export function Button({ variant = 'secondary', className, ...p }: BtnProps) {
  const base = btnBase;
  const v = {
    primary: 'btn-ink',
    secondary: 'btn-card',
    ghost: 'text-ink-2 hover:bg-sunken hover:text-ink',
    danger: 'bg-danger-soft text-danger hover:brightness-95',
  }[variant];
  return <button type="button" className={cx(base, v, className)} {...p} />;
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLElement> & { as?: never }) {
  return <section className={cx('rounded-card bg-card shadow-card', className)} {...p} />;
}

/** A round icon-only button: always pass `label`, which becomes its accessible name and tooltip. */
export function IconButton({ label, className, children, tone = 'sunken', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'sunken' | 'plain' }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx('flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:text-ink disabled:opacity-45', tone === 'sunken' ? 'bg-sunken hover:bg-line' : 'hover:bg-sunken', className)} {...p}>{children}</button>
  );
}

/** A card's heading row: an optional icon bubble, the title, and actions on the right (design system: Card head). */
export function CardHead({ icon, title, id, actions, className }: { icon?: React.ReactNode; title: React.ReactNode; id?: string; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between gap-3', className)}>
      <h2 id={id} className="flex min-w-0 items-center gap-3 text-[17px] font-semibold tracking-[-0.01em]">
        {icon && <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">{icon}</span>}
        <span className="truncate">{title}</span>
      </h2>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}

/** A round count beside a label (design system: Chip). Inverts inside a selected black pill. */
export const Chip = ({ n, on, label }: { n: number; on?: boolean; label?: string }) => (
  <span className={cx('inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums', on ? 'bg-primary-ink text-primary' : 'bg-lilac-50 text-lilac-ink')}>
    {label && <span className="sr-only">{label}</span>}<span aria-hidden={label ? true : undefined}>{n > 99 ? '99+' : n}</span>
  </span>
);

/** Priority and date pills with gradients: only Urgent, Due and Low priority use them (design system: Tag). */
export function PriorityTag({ kind, icon, children }: { kind: 'urgent' | 'due' | 'calm'; icon?: React.ReactNode; children: React.ReactNode }) {
  return <span className={cx('inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium', `tag-${kind}`)}>{icon}{children}</span>;
}

/** The class recipe for one pill tab (or a link styled as one): white pill, glossy black when selected. */
export const tabPill = (on: boolean) => cx('inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors', on ? 'btn-ink' : 'bg-card text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink');
export const tabList = 'flex flex-wrap gap-2';

/** Pill tabs: separate white pills, the selected one glossy black, with an optional count (design system: Tabs). */
/**
 * Arrow keys, Home and End for a row of tabs or radios: put it on the tablist (or radiogroup). Focus moves and the newly
 * focused one is activated, as the ARIA pattern for automatic activation describes.
 */
export function onRovingKeys(e: React.KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"],[role="radio"]')];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
  if (n == null) return;
  e.preventDefault();
  const next = items[(n + items.length) % items.length]!;
  next.focus(); next.click();
}

export function PillTabs<K extends string>({ label, tabs, value, onChange, className }: { label: string; tabs: { key: K; label: string; count?: number; badge?: React.ReactNode }[]; value: K; onChange: (k: K) => void; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => { const n = (i + tabs.length) % tabs.length; refs.current[n]?.focus(); onChange(tabs[n]!.key); };
  return (
    <div role="tablist" aria-label={label} className={cx('flex flex-wrap gap-2', className)}>
      {tabs.map((t, i) => {
        const on = t.key === value;
        return (
          <button key={t.key} ref={(el) => { refs.current[i] = el; }} role="tab" type="button" aria-selected={on} tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.key)} onKeyDown={(e) => { if (e.key === 'ArrowRight') move(i + 1); if (e.key === 'ArrowLeft') move(i - 1); }}
            className={cx('inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-colors', on ? 'btn-ink' : 'bg-card text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink')}>
            {t.label}{t.count != null && <Chip n={t.count} on={on} />}{t.badge}
          </button>
        );
      })}
    </div>
  );
}

const TINTS = ['bg-lilac-300', 'bg-rose-300', 'bg-amber-300', 'bg-mint-50'];
/** Round initials; one person keeps one colour, chosen from their name (design system: Avatar). */
export function Avatar({ name, size = 30, ring = true }: { name: string; size?: number; ring?: boolean }) {
  const initials = name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  const tint = TINTS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
  return <span aria-hidden="true" title={name} style={{ width: size, height: size, fontSize: Math.round(size * 0.37) }} className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-ink', tint, ring && 'ring-2 ring-card')}>{initials}</span>;
}
export function AvatarStack({ names, max = 3 }: { names: string[]; max?: number }) {
  if (names.length === 0) return null;
  const extra = names.length - max;
  return (
    <span className="inline-flex items-center" aria-label={names.join(', ')} role="img">
      {names.slice(0, max).map((n, i) => <span key={n + i} className={i ? '-ml-2' : ''}><Avatar name={n} /></span>)}
      {extra > 0 && <span className="ml-2 text-[13px] font-semibold text-ink-2">+{extra}</span>}
    </span>
  );
}

/** A gradient card for the one live thing on a dashboard (design system: Widget). Two per screen at most. */
export function Widget({ glow, icon, title, action, children, className, ...p }: React.HTMLAttributes<HTMLElement> & { glow: 'lilac' | 'rose' | 'amber'; icon: React.ReactNode; title: string; action?: React.ReactNode }) {
  return (
    <section className={cx('flex min-h-[168px] flex-col gap-4 rounded-card p-5', `glow-${glow}`, className)} {...p}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-[17px] font-semibold"><span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-card/70">{icon}</span>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => React.ReactNode }) {
  const id = useId();
  const msg = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">{label}</label>
      {children(id, msg ? `${id}-msg` : undefined)}
      {msg && <p id={`${id}-msg`} className={cx('text-xs', error ? 'text-danger' : 'text-muted')}>{msg}</p>}
    </div>
  );
}

// Fields sit in a sunken well with a visible edge and turn white when focused (design system: Input). 16px on phones: no zoom.
const control = 'h-11 rounded-control border border-line-strong bg-sunken px-3.5 text-base text-ink transition-colors placeholder:text-muted focus:bg-card sm:text-sm';
// Controls fill their container unless the caller sets an explicit width (a `w-*` class), which must win.
const widthOf = (className?: string) => (className && /(^|\s)w-/.test(className) ? '' : 'w-full');
export const Input = ({ className, ...p }: React.ComponentProps<'input'>) => <input className={cx(control, widthOf(className), className)} {...p} />;
export const Select = ({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx(control, widthOf(className), className)} {...p} />;
export const Textarea = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={cx(control, widthOf(className), 'h-auto min-h-24 py-2', className)} {...p} />
);

type Tone = 'neutral' | 'success' | 'warn' | 'info' | 'danger';
export function Badge({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode }) {
  const t = {
    neutral: 'bg-sunken text-ink-2',
    success: 'bg-mint-50 text-mint-ink',
    warn: 'bg-amber-50 text-amber-ink',
    info: 'bg-lilac-50 text-lilac-ink',
    danger: 'bg-danger-soft text-danger',
  }[tone];
  return <span className={cx('inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium [&_svg]:size-3.5', t)}>{icon}{children}</span>;
}

/** The row of filters above a list (design system: Toolbar): a search pill and pill selects, labelled for assistive tech. */
export const Toolbar = ({ children, className }: { children: React.ReactNode; className?: string }) => <div className={cx('flex flex-wrap items-center gap-2 px-5 pb-4', className)}>{children}</div>;
export function SearchPill({ label, className, ...p }: React.ComponentProps<'input'> & { label: string }) {
  return (
    <div className={cx('relative min-w-[200px] flex-1 sm:max-w-sm', className)}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input type="search" aria-label={label} className="h-10 w-full rounded-full border border-line bg-sunken pl-10 pr-4 text-base text-ink transition-colors placeholder:text-muted focus:bg-card sm:text-sm" {...p} />
    </div>
  );
}
export const FilterSelect = ({ label, className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) => (
  <select aria-label={label} title={label} className={cx('h-10 rounded-full border border-line bg-sunken pl-4 pr-9 text-sm font-medium text-ink-2 transition-colors hover:text-ink focus:bg-card', className)} {...p} />
);

/** Native <dialog>: focus trap, Escape to close, and inert background come from the browser. */
export function Dialog({ open, onClose, title, children, footer, wide, locked }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean | 'xl'; /** Escape and outside clicks do nothing (work in progress would be lost). */ locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (locked) e.preventDefault(); }} onClick={(e) => { if (e.target === ref.current && !locked) onClose(); }}
      className={`m-auto ${wide === 'xl' ? 'w-[min(1040px,calc(100vw-32px))]' : wide ? 'w-[min(760px,calc(100vw-32px))]' : 'w-[min(520px,calc(100vw-32px))]'} rounded-card border-0 bg-card p-0 text-ink shadow-pop`}>
      {open && (
        <div className={`flex flex-col ${wide === 'xl' ? 'h-[92vh]' : 'max-h-[85vh]'}`}>
          <div className="flex items-center justify-between gap-3 px-6 pb-2 pt-5">
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
            <IconButton label="Close" onClick={onClose} disabled={locked} className="size-9"><X aria-hidden="true" size={18} strokeWidth={2} /></IconButton>
          </div>
          <div className={`overflow-y-auto px-6 py-4 ${wide === 'xl' ? 'flex min-h-0 flex-1 flex-col' : ''}`}>{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** A side panel for quick inspection from a list (PRD §11.2); the full page stays one click away. Native <dialog>, so focus and Escape are handled. */
export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-0 ml-auto h-dvh max-h-dvh w-[min(480px,100vw)] max-w-none rounded-l-card border-0 bg-card p-0 text-ink shadow-pop">
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
            <h2 className="truncate text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
            <IconButton label="Close" onClick={onClose} className="size-9"><X aria-hidden="true" size={18} strokeWidth={2} /></IconButton>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** The row's quick-look trigger: an icon button, so the row's own click (open the full page) is unaffected. */
export function QuickLookButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Quick look: ${label}`} title="Quick look" className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink">
      <PanelRight size={16} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span aria-hidden="true" className="mb-2 flex gap-1.5"><span className="size-3 rounded-full bg-lilac-300" /><span className="size-3 rounded-full bg-rose-300" /><span className="size-3 rounded-full bg-amber-300" /></span>
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="max-w-sm text-muted">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export const Spinner = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" className="flex w-full items-center justify-center gap-2.5 px-6 py-16 text-muted">
    <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-lilac-100 border-t-lilac-ink" />
    {label}…
  </div>
);

export const ErrorNote = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="rounded-[18px] px-4 py-3 text-[13px] bg-danger-soft text-danger">{error instanceof Error ? error.message : 'Something went wrong'}</p> : null;

export const Stat = ({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: string; tone?: 'good' | 'warn' }) => (
  <div className="flex flex-col gap-2 rounded-card bg-card px-5 py-5 shadow-card">
    <div className="text-[13px] font-medium text-muted">{label}</div>
    <div className="flex flex-wrap items-baseline gap-2.5">
      <span className="fig text-[28px] font-semibold leading-[34px] tracking-[-0.03em]">{value}</span>
      {note && <span className={cx('text-sm font-medium', tone === 'good' ? 'text-ok-ink' : tone === 'warn' ? 'text-warn-ink' : 'text-muted')}>{note}</span>}
    </div>
  </div>
);

export const Table = ({ children, minWidth = 640 }: { children: React.ReactNode; minWidth?: number }) => (
  <div className="overflow-x-auto px-5">
    <table className="w-full border-collapse text-sm" style={{ minWidth }}>{children}</table>
  </div>
);
/**
 * A table row that opens its record on a click anywhere in the row. The record's name inside stays a real link, so
 * keyboard, screen-reader, middle-click and open-in-new-tab all keep working; controls inside the row keep their own clicks.
 */
export function RowLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <tr
      className={cx('cursor-pointer transition-colors duration-100 hover:bg-sunken/70', className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a, button, select, input, textarea, label, [role="menu"]')) return;
        if (window.getSelection()?.toString()) return; // the user is selecting text, not navigating
        if (e.metaKey || e.ctrlKey) window.open(href, '_blank', 'noopener'); else router.push(href);
      }}
    >{children}</tr>
  );
}

export const Th = ({ right, children }: { right?: boolean; children?: React.ReactNode }) => (
  <th scope="col" className={cx('bg-sunken px-4 py-3 text-[13px] font-medium text-muted first:rounded-l-full last:rounded-r-full', right ? 'text-right' : 'text-left')}>{children}</th>
);
export const Td = ({ right, className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement> & { right?: boolean }) => (
  <td className={cx('border-b border-line px-4 py-3 align-middle', right && 'fig text-right', className)} {...p} />
);

/** Progress as a bar plus text, so it never relies on colour alone. */
export function ProgressBar({ basisPoints, done, total, label = 'Progress' }: { basisPoints: number; done: number; total: number; label?: string }) {
  const pct = Math.round(basisPoints / 100);
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={total === 0 ? 'No tasks yet' : `${pct}% (${done} of ${total} tasks)`}
        className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-gradient-to-r from-lilac-300 to-lilac-ink" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-24 shrink-0 text-right text-[13px] text-muted">{total === 0 ? 'No tasks yet' : `${pct}%, ${done}/${total}`}</span>
    </div>
  );
}
