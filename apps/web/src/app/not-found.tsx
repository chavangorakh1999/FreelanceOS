import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';

export default function NotFound() {
  return (
    <AuthShell>
      <title>Page not found, FreelanceOS</title>
      <span className="inline-flex h-6 items-center rounded-full bg-lilac-50 px-2.5 text-[12px] font-medium text-lilac-ink">404</span>
      <h1 className="mt-3 text-[30px] font-semibold leading-9 tracking-[-0.03em]">This page doesn’t exist</h1>
      <p className="mt-2 text-ink-2">The link may be incomplete, or the page has moved.</p>
      <div className="mt-7 flex flex-wrap gap-2">
        <Link href="/dashboard" className="btn-ink inline-flex h-10 items-center rounded-full px-[18px] text-sm font-medium">Go to your workspace</Link>
        <Link href="/portal" className="btn-card inline-flex h-10 items-center rounded-full px-[18px] text-sm font-medium">Client portal</Link>
      </div>
    </AuthShell>
  );
}
