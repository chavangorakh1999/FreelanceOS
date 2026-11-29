import { formatMoney, money } from '@freelanceos/shared';
import type { MoneyJson } from './api';

export const fmtMoney = (m: { amountMinor: string; currency: string } | MoneyJson, locale = 'en-IN') =>
  formatMoney(money(BigInt(m.amountMinor), m.currency), { locale });

export const fmtDate = (iso: string | Date, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }, locale = 'en-IN') =>
  new Intl.DateTimeFormat(locale, opts).format(new Date(iso));

export const fmtDateTime = (iso: string | Date) =>
  fmtDate(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const LABELS: Record<string, (m: Record<string, unknown> | null) => string> = {
  'workspace.created': () => 'Workspace created',
  'document.uploaded': (m) => `Document uploaded${m?.title ? `: ${String(m.title)}` : ''}`,
  'document.version_added': () => 'New document version added',
  'document.updated': () => 'Document details changed',
  'document.linked': () => 'Document linked to a record',
  'document.unlinked': () => 'Document link removed',
  'document.shared': (m) => `Document shared with the client${m?.title ? `: ${String(m.title)}` : ''}`,
  'document.unshared': () => 'Document no longer shared',
  'document.archived': () => 'Document archived',
  'document.restored': () => 'Document restored',
  'portal.invited': () => 'Client invited to the portal',
  'portal.invitation_revoked': () => 'Portal invitation cancelled',
  'portal.invitation_accepted': () => 'Client joined the portal',
  'portal.access_revoked': () => 'Portal access removed',
  'portal.access_updated': () => 'Portal access changed',
  'change_request.shared': () => 'Change request shared with the client',
  'auth.signed_in': () => 'Signed in',
  'auth.session_revoked': () => 'A session was revoked',
  'auth.password_changed': () => 'Password changed',
  'client.created': (m) => `Client created${m?.name ? `: ${String(m.name)}` : ''}`,
  'client.updated': () => 'Client updated',
  'client.archived': () => 'Client archived',
  'client.restored': () => 'Client restored',
  'client.interaction_logged': (m) => `Interaction logged${m?.type ? ` (${String(m.type).toLowerCase()})` : ''}`,
  'contact.created': () => 'Contact added',
  'contact.updated': () => 'Contact updated',
  'agreement.version_saved': () => 'Agreement draft saved',
  'auth.password_reset': () => 'Password reset',
  'auth.password_reset_requested': () => 'Password reset requested',
  'client.exported': () => 'Client data exported',
  'contact.erased': () => 'Contact erased',
  'gateway.checkout_started': () => 'Client started an online payment',
  'gateway.connected': () => 'Payment gateway connected',
  'gateway.disconnected': () => 'Payment gateway disconnected',
  'invoice.payment_notice': () => 'Client says they paid',
  'portal.password_changed': () => 'Client changed their password',
  'portal.signed_in': () => 'Client signed in to the portal',
  'project.client_access_updated': () => 'Client access changed',
  'proposal.duplicated': () => 'Proposal duplicated',
  'proposal.version_created': () => 'New proposal version',
  'proposal.version_saved': () => 'Proposal draft saved',
  'scope.version_created': () => 'New scope version',
  'scope.version_saved': () => 'Scope draft saved',
  'task.assigned': () => 'Task assigned',
  'task.completed_by_client': () => 'Client completed a task',
  'task.created': () => 'Task created',
  'task.dependency_added': () => 'Task dependency added',
  'task.dependency_removed': () => 'Task dependency removed',
  'template.archived': () => 'Template archived',
  'template.created': () => 'Template created',
  'workspace.exported': () => 'Workspace exported',
  'workspace.logo_removed': () => 'Logo removed',
  'workspace.logo_updated': () => 'Logo updated',
  'workspace.profile_updated': () => 'Business profile updated',
  'time.logged': (m) => (typeof m?.minutes === 'number' ? `${fmtMinutes(m.minutes)} logged` : 'Time logged'),
  'time.deleted': () => 'Time entry deleted',
  'time.billed': (m) => (typeof m?.minutes === 'number' ? `${fmtMinutes(m.minutes)} billed` : 'Hours billed'),
  'contact.archived': () => 'Contact archived',
  'contact.primary_changed': () => 'Primary contact changed',
  'engagement.created': () => 'Lead created',
  'engagement.updated': () => 'Lead updated',
  'engagement.stage_changed': (m) => `Moved to ${m?.toName ? String(m.toName) : 'a new stage'}`,
  'engagement.archived': () => 'Lead archived',
  'engagement.restored': () => 'Lead restored',
  'engagement.requirement_added': () => 'Requirement added',
  'proposal.created': () => 'Proposal created',
  'proposal.shared': () => 'Proposal shared',
  'proposal.accepted': () => 'Proposal accepted',
  'proposal.rejected': () => 'Proposal rejected',
  'proposal.changes_requested': () => 'Changes requested on a proposal',
  'agreement.created': () => 'Agreement created',
  'agreement.sent': () => 'Agreement sent for signature',
  'agreement.signer_signed': () => 'A signature was recorded',
  'agreement.signed': () => 'Agreement fully signed',
  'agreement.declined': () => 'Agreement declined',
  'agreement.voided': () => 'Agreement voided',
  'project.created': () => 'Project created',
  'project.status_changed': (m) => `Project ${String(m?.to ?? '').toLowerCase().replace('_', ' ')}`,
  'scope.submitted': () => 'Scope submitted for review',
  'scope.approved': () => 'Scope approved and frozen',
  'scope.changes_requested': () => 'Scope sent back for changes',
  'milestone.created': () => 'Milestone added',
  'milestone.status_changed': (m) => `Milestone ${String(m?.to ?? '').toLowerCase().replace('_', ' ')}`,
  'task.status_changed': (m) => `Task ${String(m?.to ?? '').toLowerCase().replace('_', ' ')}`,
  'change_request.submitted': () => 'Change request raised',
  'change_request.assessed': () => 'Change impact assessed',
  'change_request.withdrawn': () => 'Change request withdrawn',
  'change_request.addendum_completed': () => 'Agreement addendum recorded',
  'invoice.draft_created': () => 'Invoice drafted',
  'invoice.draft_saved': () => 'Invoice draft saved',
  'invoice.draft_deleted': () => 'Invoice draft deleted',
  'invoice.issued': (m) => `Invoice ${m?.number ? String(m.number) + ' ' : ''}issued`,
  'invoice.voided': (m) => `Invoice ${m?.number ? String(m.number) + ' ' : ''}voided`,
  'invoice.shared': () => 'Invoice shared with the client',
  'credit_note.issued': (m) => `Credit note ${m?.number ? String(m.number) : ''} issued`,
  'payment.recorded': () => 'Payment recorded',
  'payment.allocated': () => 'Payment applied to invoices',
  'payment.reversed': () => 'Payment reversed',
};

const fmtMinutes = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
/** Unknown codes still read as words: "change_request.client_approved" → "Change request client approved". */
const humanize = (action: string) => { const t = action.replace(/[._]/g, ' ').replace(/\bengagement\b/g, 'lead'); return t.charAt(0).toUpperCase() + t.slice(1); };
export const describeAction = (action: string, meta: Record<string, unknown> | null) => LABELS[action]?.(meta) ?? humanize(action);

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** "2.5000" → "2.5", "90.0000" → "90", "90" → "90". Trailing zeros are trimmed only after a decimal point. */
export const trimDecimal = (q: string) => (q.includes('.') ? q.replace(/0+$/, '').replace(/\.$/, '') : q) || '0';
