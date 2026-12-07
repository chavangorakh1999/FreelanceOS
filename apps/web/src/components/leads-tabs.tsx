'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { tabList, tabPill } from '@/components/ui';

/** Leads and the clients they come from share one place: the pipeline and the client directory. */
export function LeadsTabs() {
  const path = usePathname();
  const tabs = [['/engagements', 'Pipeline'], ['/clients', 'Clients']] as const;
  return (
    <nav aria-label="Leads sections" className={tabList}>
      {tabs.map(([href, label]) => {
        const on = path === href || path.startsWith(href + '/');
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined}
          className={tabPill(on)}>{label}</Link>;
      })}
    </nav>
  );
}
