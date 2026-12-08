'use client';

import { useQuery } from '@tanstack/react-query';
import { Bell, Files, FileSignature, FileText, FolderKanban, Home, LogOut, Receipt, UserRound } from 'lucide-react';
import Link from 'next/link';
import { tabPill, Chip } from '@/components/ui';
import { usePathname } from 'next/navigation';
import { papi, portalBlobUrl } from '@/lib/portal-api';
import { usePortalAuth, usePortalMe } from '@/lib/portal-auth';

const NAV = [
  { label: 'Overview', href: '/portal', icon: Home, exact: true },
  { label: 'Proposals', href: '/portal/proposals', icon: FileText },
  { label: 'Agreements', href: '/portal/agreements', icon: FileSignature },
  { label: 'Projects', href: '/portal/projects', icon: FolderKanban },
  { label: 'Invoices', href: '/portal/invoices', icon: Receipt },
  { label: 'Documents', href: '/portal/documents', icon: Files },
];
const ICON = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;

/** Mobile-first: a slim header with a scrolling tab bar. Clients mostly arrive from an email on a phone. */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const me = usePortalMe();
  const { logout } = usePortalAuth();
  const path = usePathname();
  const unread = useQuery({ queryKey: ['portal', 'unread'], queryFn: () => papi<{ count: number }>('/portal/notifications/unread-count'), refetchInterval: 60_000 });
  const isActive = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + '/'));
  const count = unread.data?.count ?? 0;

  return (
    <div className="min-h-screen bg-canvas sm:p-3">
    <div className="flex min-h-screen flex-col bg-surface sm:min-h-[calc(100vh-24px)] sm:rounded-frame sm:shadow-card">
      <header>
        <div className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BusinessMark name={me.businessName} version={me.logoVersion} />
            <div className="min-w-0 leading-tight"><div className="truncate text-[17px] font-semibold tracking-[-0.02em]">{me.businessName}</div><div className="truncate text-[13px] text-muted">for {me.organization.name}</div></div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/portal/notifications" aria-label={count ? `Notifications, ${count} unread` : 'Notifications'} className="relative flex size-10 items-center justify-center rounded-full bg-card text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink">
              <Bell {...ICON} />{count > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1"><Chip n={count} /></span>}
            </Link>
            <Link href="/portal/account" aria-label="Your account" className="flex size-10 items-center justify-center rounded-full bg-card text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink"><UserRound {...ICON} /></Link>
            <button type="button" onClick={() => void logout()} aria-label="Sign out" className="flex size-10 items-center justify-center rounded-full bg-card text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink"><LogOut {...ICON} /></button>
          </div>
        </div>
        {/* From sm up the sections sit under the header as tabs; on a phone they move to a bar at the thumb. */}
        <nav aria-label="Portal" className="mx-auto hidden w-full max-w-[1040px] px-2 sm:block sm:px-4">
          <ul className="flex flex-wrap gap-2 pb-2 pt-2">
            {NAV.map(({ label, href, icon: Icon, exact }) => (
              <li key={href}><Link href={href} aria-current={isActive(href, exact) ? 'page' : undefined}
                className={tabPill(isActive(href, exact))}><Icon {...ICON} size={16} />{label}</Link></li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-8">
        {me.role === 'VIEWER' && <p className="rounded-[18px] px-4 py-3 text-[13px] bg-lilac-50 text-lilac-ink">You have read-only access. To accept, sign or approve, ask {me.businessName} to give you approval rights.</p>}
        {children}
      </main>
      <nav aria-label="Portal sections" className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[300] rounded-card bg-card p-1.5 shadow-pop sm:hidden">
        <ul className="grid grid-cols-6">
          {NAV.map(({ label, href, icon: Icon, exact }) => (
            <li key={href}><Link href={href} aria-current={isActive(href, exact) ? 'page' : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${isActive(href, exact) ? 'text-ink' : 'text-muted'}`}>
              <span className={`flex h-7 w-11 items-center justify-center rounded-full ${isActive(href, exact) ? 'btn-ink' : ''}`}><Icon {...ICON} size={18} /></span>{label}</Link></li>
          ))}
        </ul>
      </nav>
      <footer className="mx-auto hidden w-full max-w-[1040px] px-4 pb-8 text-[13px] text-muted sm:block sm:px-6">Shared securely by {me.businessName}.</footer>
    </div>
    </div>
  );
}

/** The freelancer's logo when they have one, else the first letter of the business name. */
function BusinessMark({ name, version }: { name: string; version: number | null }) {
  const img = useQuery({ queryKey: ['portal', 'logo', version], queryFn: () => portalBlobUrl('/portal/branding/logo'), enabled: version !== null, staleTime: Infinity });
  // eslint-disable-next-line @next/next/no-img-element
  if (version !== null && img.data) return <img src={img.data} alt={name} className="h-8 max-w-28 shrink-0 object-contain" />;
  return <span aria-hidden="true" className="btn-ink flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">{name.charAt(0).toUpperCase()}</span>;
}
