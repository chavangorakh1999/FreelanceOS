'use client';

import {
  Activity, Bell, CalendarDays, ChevronsUpDown, FolderKanban, Funnel, Home, LogOut, Menu, Mic,
  PanelLeftClose, PanelLeftOpen, Plus, Receipt, Settings, X, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { CommandPalette } from '@/components/command-palette';
import { CreateMenu } from '@/components/create-menu';
import { RunningTimer } from '@/components/running-timer';
import { CrumbsProvider, CrumbTrail } from '@/components/crumbs';
import { ThemeToggle } from '@/components/theme-toggle';
import { Avatar, Chip, IconButton } from '@/components/ui';
import { api, Paged, ProjectSummary } from '@/lib/api';
import { useAuth, useMe } from '@/lib/auth';

interface Item { label: string; href: string; icon: LucideIcon }
/**
 * Leads (with the clients they come from) stay on their own; everything after a lead (proposals, agreements, scope, changes, work, invoices, files) lives
 * inside its project, so nothing has to be tagged with a project. Cross-project views are kept to money and dates.
 */
const MENU: Item[] = [
  { label: 'Overview', href: '/dashboard', icon: Home },
  { label: 'Notifications', href: '/notifications', icon: Bell },
  { label: 'Leads', href: '/engagements', icon: Funnel },
  { label: 'Projects', href: '/projects', icon: FolderKanban },
  { label: 'Meetings', href: '/meetings', icon: Mic },
  { label: 'Calendar', href: '/calendar', icon: CalendarDays },
  { label: 'Finance', href: '/finance', icon: Receipt },
  { label: 'Activity', href: '/activity', icon: Activity },
  { label: 'Settings', href: '/settings', icon: Settings },
];

const ICON = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;
/** Pages of records that live inside a project light up Projects; money pages light up Finance. */
const HOME_OF: [RegExp, string][] = [[/^\/clients(\/|$)/, '/engagements'], [/^\/(proposals|agreements|change-requests|changes|documents|estimator)(\/|$)/, '/projects'], [/^\/(invoices|payments)(\/|$)/, '/finance']];
const navPath = (path: string) => HOME_OF.find(([re]) => re.test(path))?.[1] ?? path;

function Logo() {
  return (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 rounded-full">
      <span aria-hidden="true" className="btn-ink flex size-9 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold">F</span>
      <span className="truncate text-[17px] font-semibold tracking-[-0.02em]">FreelanceOS</span>
    </Link>
  );
}

const sectionLabel = 'px-3 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted';

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const me = useMe();
  const { logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  // PRD §11.1: a collapsible left navigation. Remembered per browser; storage may be unavailable, which only means it resets.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem('fos.sidebar') === 'collapsed'); } catch { /* storage unavailable */ } }, []);
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem('fos.sidebar', c ? 'open' : 'collapsed'); } catch { /* ignore */ } return !c; });
  useEffect(() => setMenuOpen(false), [path]);
  const unread = useQuery({ queryKey: ['notifications-unread'], queryFn: () => api<{ count: number }>('/notifications/unread-count'), refetchInterval: 60_000 });
  const count = unread.data?.count ?? 0;
  // The workspace's live projects, one click from anywhere (like a team's ongoing projects).
  const projects = useQuery({ queryKey: ['projects', 'sidebar'], queryFn: () => api<Paged<ProjectSummary>>('/projects', { query: { pageSize: 20 } }) });
  const live = (projects.data?.items ?? []).filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED').slice(0, 5);
  const section = MENU.find((i) => navPath(path) === i.href || navPath(path).startsWith(i.href + '/'))?.label;
  const C = 'lg:group-data-[collapsed]/nav'; // collapsed-rail variant prefix

  return (
    <div className="min-h-screen bg-canvas lg:p-3">
      <div className="flex min-h-screen flex-col bg-surface lg:min-h-[calc(100vh-24px)] lg:rounded-frame lg:shadow-card">
        {/* Top bar: logo over the sidebar, search in the middle, theme and the global actions on the right. */}
        <header className="sticky top-0 z-[200] flex h-[68px] items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-md sm:px-5 lg:static lg:rounded-t-frame lg:border-0 lg:bg-transparent lg:px-4 lg:pt-1 lg:backdrop-blur-none">
          <div className={`flex min-w-0 items-center gap-2 lg:w-[248px] lg:shrink-0 ${collapsed ? 'lg:w-auto' : ''}`}>
            <span className={collapsed ? 'lg:hidden' : ''}><Logo /></span>
            <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} tone="plain" onClick={toggle} className="ml-auto hidden lg:flex">
              {collapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}
            </IconButton>
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 md:justify-between">
            <CommandPalette />
            <div className="flex shrink-0 items-center gap-2">
              <RunningTimer />
              <span className="hidden sm:block"><ThemeToggle /></span>
              <CreateMenu />
              <button type="button" aria-expanded={menuOpen} aria-controls="primary-nav" aria-label="Menu" onClick={() => setMenuOpen((o) => !o)} className="flex size-10 items-center justify-center rounded-full bg-sunken text-ink-2 lg:hidden">
                {menuOpen ? <X {...ICON} /> : <Menu {...ICON} />}
              </button>
            </div>
          </div>
        </header>

        <div className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row lg:items-start lg:px-3 lg:pb-3">
          <nav id="primary-nav" aria-label="Workspace" data-collapsed={collapsed || undefined}
            className={`${menuOpen ? 'flex' : 'hidden'} group/nav no-scrollbar mx-3 mt-3 shrink-0 flex-col gap-0.5 rounded-card bg-card p-3 shadow-card lg:sticky lg:top-3 lg:mx-0 lg:mt-0 lg:flex lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto lg:overscroll-contain ${collapsed ? 'lg:w-[72px]' : 'lg:w-[260px]'}`}>
            {/* The workspace, like a team switcher: whose business this is. */}
            <div className={`mb-1 flex items-center gap-3 rounded-[18px] bg-sunken p-2.5 ${C}:justify-center ${C}:bg-transparent ${C}:p-0`}>
              <span aria-hidden="true" className="btn-ink flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold">{me.workspace.name.slice(0, 1).toUpperCase()}</span>
              <div className={`min-w-0 flex-1 leading-tight ${C}:hidden`}><div className="truncate text-sm font-semibold">{me.workspace.name}</div><div className="truncate text-[12px] text-muted">{me.workspace.defaultCurrency} workspace</div></div>
              <Link href="/settings" aria-label="Workspace settings" title="Workspace settings" className={`flex size-7 items-center justify-center rounded-full text-muted hover:bg-card hover:text-ink ${C}:hidden`}><ChevronsUpDown size={15} aria-hidden="true" /></Link>
            </div>

            <div className={`${sectionLabel} ${C}:sr-only`}>Menu</div>
            {MENU.map(({ label, href, icon: Icon }) => {
              const active = navPath(path) === href || navPath(path).startsWith(href + '/');
              return (
                <Link key={label} href={href} aria-current={active ? 'page' : undefined} title={collapsed ? label : undefined}
                  className={`relative flex h-10 shrink-0 items-center gap-3 rounded-full px-3.5 text-sm font-medium transition-colors ${C}:justify-center ${C}:px-0 ${active ? 'btn-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink'}`}>
                  <Icon {...ICON} /><span className={`${C}:sr-only`}>{label}</span>
                  {href === '/notifications' && count > 0 && <span className={`ml-auto ${C}:absolute ${C}:right-1 ${C}:top-0`}><Chip n={count} on={active} label={`${count} unread`} /></span>}
                </Link>
              );
            })}

            <div className={`flex items-center justify-between ${C}:hidden`}>
              <div className={sectionLabel}>Workspace</div>
              <Link href="/projects?new=1" aria-label="New project" title="New project" className="mr-1 mt-3 flex size-7 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink"><Plus size={15} aria-hidden="true" /></Link>
            </div>
            <div className={`flex flex-col gap-0.5 ${C}:hidden`}>
              {live.length === 0 && <p className="px-3.5 py-1.5 text-[13px] text-muted">{projects.isLoading ? 'Loading projects…' : 'No live projects yet.'}</p>}
              {live.map((p) => {
                const here = path.startsWith(`/projects/${p.id}`);
                return (
                  <Link key={p.id} href={`/projects/${p.id}`} aria-current={here ? 'page' : undefined}
                    className={`flex h-9 items-center gap-2.5 rounded-full px-3.5 text-[13px] ${here ? 'bg-gradient-to-r from-lilac-100 to-lilac-50 font-medium text-lilac-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink'}`}>
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${p.status === 'ACTIVE' ? 'bg-lilac-ink' : p.status === 'ON_HOLD' ? 'bg-amber-300' : 'bg-line-strong'}`} />
                    <span className="truncate">{p.name}</span>
                  </Link>
                );
              })}
            </div>

            {/* The person and the way out, at the foot. */}
            <div className={`mt-3 flex items-center gap-3 border-t border-line px-1 pt-3 ${C}:flex-col ${C}:px-0`}>
              <Avatar name={me.user.name} size={34} ring={false} />
              <div className={`min-w-0 flex-1 leading-tight ${C}:hidden`}><div className="truncate text-sm font-medium">{me.user.name}</div><div className="truncate text-[12px] text-muted">{me.user.email}</div></div>
              <IconButton label="Sign out" tone="plain" onClick={() => void logout()}><LogOut {...ICON} /></IconButton>
            </div>
            <div className="mt-2 flex justify-center sm:hidden"><ThemeToggle /></div>
          </nav>

          <CrumbsProvider>
            <main className="mx-auto flex w-full min-w-0 max-w-[1320px] flex-1 flex-col gap-6 px-4 pb-10 pt-4 sm:px-6 lg:px-5 lg:pt-1">
              <CrumbTrail fallback={section ? [{ label: section }] : []} />
              {children}
            </main>
          </CrumbsProvider>
        </div>
      </div>
    </div>
  );
}
