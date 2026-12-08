import { AuthShell } from '@/components/auth-shell';

export function PortalFrame({ children }: { children: React.ReactNode }) {
  return <AuthShell product="Client portal" wide title="Everything shared with you, in one place." line="Review proposals, sign agreements, follow projects and pay invoices.">{children}</AuthShell>;
}
