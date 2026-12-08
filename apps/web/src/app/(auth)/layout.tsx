import { AuthShell } from '@/components/auth-shell';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthShell wide title="From first conversation to final payment." line="Leads, proposals, projects, time and invoices in one calm place.">{children}</AuthShell>;
}
