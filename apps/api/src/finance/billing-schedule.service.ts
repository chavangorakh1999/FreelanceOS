import { Injectable } from '@nestjs/common';
import { money, toDecimalString } from '@freelanceos/shared';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth';
import { DomainError, notFound } from '../common/errors';
import { moneyToJson } from '../common/money-dto';
import { PrismaService } from '../prisma/prisma.service';
import { InvoicesService } from './invoices.service';

type Tx = Prisma.TransactionClient;
const LIVE = { status: { not: 'VOID' as const } };

/**
 * The billing schedule: what a project will bill comes from what the client agreed to, not from invoices typed by hand.
 *  - An accepted proposal's percentage payment terms become one draft invoice each (its lines split by the percentage,
 *    each keeping its tax rate; the last payment takes the rounding remainder, so the drafts add up to the proposal).
 *  - An approved change request with a cost becomes one draft invoice.
 * Drafts wait until the freelancer releases them (issue and send). Each is linked to its term or change request, so it is
 * never created twice; deleting or voiding it lets it be drafted again from the schedule.
 */
@Injectable()
export class BillingScheduleService {
  constructor(private readonly prisma: PrismaService, private readonly invoices: InvoicesService, private readonly audit: AuditService) {}

  /** Called in the acceptance transaction (staff or portal). Returns the drafts created. */
  async fromProposal(tx: Tx, a: AuthContext, proposalId: string, only?: string) {
    const p = await tx.proposal.findUniqueOrThrow({
      where: { id: proposalId },
      include: { acceptedVersion: { include: { lineItems: { orderBy: { position: 'asc' } }, paymentTerms: { orderBy: { position: 'asc' }, include: { invoices: { where: LIVE, select: { id: true } } } } } } },
    });
    const v = p.acceptedVersion;
    if (!v || p.workspaceId !== a.workspaceId) return [];
    const pct = v.paymentTerms.filter((t) => t.percentageBps != null && t.percentageBps > 0);
    const fixed = v.paymentTerms.filter((t) => t.percentageBps == null && t.amountMinor != null && t.amountMinor > 0n);
    const lines = v.lineItems.filter((l) => l.netMinor > 0n);
    const allPct = pct.reduce((s, t) => s + t.percentageBps!, 0);
    const createdById = this.creator(a, p.createdById);
    const project = p.projectId ?? (await tx.project.findFirst({ where: { proposalId: p.id, workspaceId: a.workspaceId }, select: { id: true } }))?.id ?? null;
    const n = pct.length + fixed.length;
    const created: string[] = [];
    // Shares per line for every percentage term; the last takes the remainder when the terms cover 100%.
    const shares = pct.map((t, i) => lines.map((l, li) => {
      if (allPct === 10000 && i === pct.length - 1) return l.netMinor - pct.slice(0, -1).reduce((s, _x, j) => s + (l.netMinor * BigInt(pct[j]!.percentageBps!)) / 10000n, 0n);
      void li; return (l.netMinor * BigInt(t.percentageBps!)) / 10000n;
    }));
    const ordered = v.paymentTerms.filter((t) => pct.includes(t) || fixed.includes(t));
    for (const [k, t] of ordered.entries()) {
      if (t.invoices.length > 0 || (only && t.id !== only)) continue;
      const pi = pct.indexOf(t);
      // One invoice line per tax rate: the payment's share of the lines at that rate (a lone line keeps its own description).
      const byTax = new Map<number, { minor: bigint; idx: number[] }>();
      lines.forEach((l, li) => { const g = byTax.get(l.taxBps) ?? { minor: 0n, idx: [] }; g.minor += pi >= 0 ? shares[pi]![li]! : 0n; g.idx.push(li); byTax.set(l.taxBps, g); });
      const pctText = pi >= 0 ? `${t.percentageBps! / 100}%` : '';
      const rows = pi >= 0
        ? [...byTax.entries()].filter(([, g]) => g.minor > 0n).map(([taxBps, g]) => ({
            description: (g.idx.length === 1 ? `${lines[g.idx[0]!]!.description} (${t.label}, ${pctText})` : `${t.label}: ${pctText} of ${p.number}, ${p.title}${byTax.size > 1 ? ` (items taxed at ${taxBps / 100}%)` : ''}`).slice(0, 500),
            quantity: '1', unitLabel: 'item', unitRate: toDecimalString(money(g.minor, v.currency)), taxBps,
          }))
        : [{ description: `${p.title}: ${t.label}`.slice(0, 500), quantity: '1', unitLabel: 'item', unitRate: toDecimalString(money(t.amountMinor!, v.currency)), taxBps: lines[0]?.taxBps ?? 0 }];
      if (rows.length === 0) continue;
      const inv = await this.invoices.draftIn(tx, {
        workspaceId: a.workspaceId, createdById, clientId: p.clientId, projectId: project, currency: v.currency, paymentTermsDays: t.dueInDays,
        notes: `Payment ${k + 1} of ${n} for ${p.number} (${p.title}): ${t.label}.`, paymentTermId: t.id, lines: rows,
      });
      created.push(inv.id);
      await this.audit.record(tx, { workspaceId: a.workspaceId, actorId: createdById, action: 'invoice.scheduled', targetType: 'invoice', targetId: inv.id, ip: a.ip, metadata: { proposalId: p.id, paymentTermId: t.id, label: t.label } });
    }
    return created;
  }

  /** Called in the change request's approval transaction. One draft for its cost, unless one is already live. */
  async fromChange(tx: Tx, a: AuthContext, changeRequestId: string) {
    const cr = await tx.changeRequest.findUniqueOrThrow({ where: { id: changeRequestId }, include: { project: { select: { id: true, clientId: true, ownerId: true } }, assessments: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    const cost = cr.assessments[0];
    if (!cost || cost.costDeltaMinor <= 0n || cr.workspaceId !== a.workspaceId) return null;
    if (await tx.invoice.findFirst({ where: { changeRequestId, ...LIVE }, select: { id: true } })) return null;
    const settings = await tx.workspaceSettings.findUnique({ where: { workspaceId: a.workspaceId } });
    const createdById = this.creator(a, cr.project.ownerId);
    const inv = await this.invoices.draftIn(tx, {
      workspaceId: a.workspaceId, createdById, clientId: cr.project.clientId, projectId: cr.project.id, currency: cost.currency, changeRequestId,
      notes: `Additional work approved in ${cr.number}: ${cr.title}.`,
      lines: [{ description: `${cr.number}: ${cr.title}`.slice(0, 500), quantity: '1', unitLabel: 'item', unitRate: toDecimalString(money(cost.costDeltaMinor, cost.currency)), taxBps: settings?.defaultTaxBps ?? 0 }],
    });
    await this.audit.record(tx, { workspaceId: a.workspaceId, actorId: createdById, action: 'invoice.scheduled', targetType: 'invoice', targetId: inv.id, ip: a.ip, metadata: { changeRequestId, number: cr.number } });
    return inv.id;
  }

  /** The project's schedule: every agreed payment, with the invoice that bills it (or none yet). */
  async forProject(a: AuthContext, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId: a.workspaceId }, select: { id: true, clientId: true } });
    if (!project) throw notFound('Project');
    const proposals = await this.prisma.proposal.findMany({
      where: { workspaceId: a.workspaceId, status: 'ACCEPTED', OR: [{ projectId }, { projects: { some: { id: projectId } } }] },
      orderBy: { createdAt: 'asc' },
      include: { acceptedVersion: { include: { lineItems: true, paymentTerms: { orderBy: { position: 'asc' }, include: { invoices: { orderBy: { createdAt: 'desc' }, select: INV } } } } } },
    });
    const changes = await this.prisma.changeRequest.findMany({
      where: { workspaceId: a.workspaceId, projectId, status: 'APPROVED' }, orderBy: { createdAt: 'asc' },
      include: { assessments: { orderBy: { createdAt: 'desc' }, take: 1 }, invoices: { orderBy: { createdAt: 'desc' }, select: INV } },
    });
    const rows: ScheduleRow[] = [];
    for (const p of proposals) {
      const v = p.acceptedVersion!;
      const total = v.lineItems.reduce((s, l) => s + l.netMinor, 0n);
      for (const t of v.paymentTerms) {
        const amount = t.percentageBps != null ? (total * BigInt(t.percentageBps)) / 10000n : t.amountMinor;
        rows.push({
          key: `term:${t.id}`, source: { type: 'proposal', id: p.id, label: p.number }, label: t.label,
          share: t.percentageBps != null ? `${t.percentageBps / 100}%` : null, beforeTax: amount != null ? moneyToJson(money(amount, v.currency)) : null,
          billedFromTime: amount == null || amount === 0n, invoice: present(t.invoices.find((i) => i.status !== 'VOID') ?? null), termId: t.id,
        });
      }
    }
    for (const c of changes) {
      const cost = c.assessments[0];
      if (!cost || cost.costDeltaMinor <= 0n) continue;
      rows.push({ key: `change:${c.id}`, source: { type: 'change', id: c.id, label: c.number }, label: c.title, share: null, beforeTax: moneyToJson(money(cost.costDeltaMinor, cost.currency)), billedFromTime: false, invoice: present(c.invoices.find((i) => i.status !== 'VOID') ?? null), changeRequestId: c.id });
    }
    return { rows };
  }

  /** Draft again a scheduled payment whose invoice was deleted or voided. */
  async redraft(a: AuthContext, projectId: string, input: { termId?: string; changeRequestId?: string }) {
    return this.prisma.$transaction(async (tx) => {
      if (input.changeRequestId) {
        const cr = await tx.changeRequest.findFirst({ where: { id: input.changeRequestId, projectId, workspaceId: a.workspaceId, status: 'APPROVED' } });
        if (!cr) throw notFound('Change request');
        const id = await this.fromChange(tx, a, cr.id);
        if (!id) throw new DomainError('ALREADY_SCHEDULED', 'This change already has an invoice', 409);
        return { invoiceId: id };
      }
      const term = await tx.proposalPaymentTerm.findFirst({ where: { id: input.termId, workspaceId: a.workspaceId }, include: { version: { select: { proposalId: true, proposal: { select: { acceptedVersionId: true, projectId: true, projects: { select: { id: true } } } } } } } });
      const prop = term?.version.proposal;
      if (!term || !prop || prop.acceptedVersionId !== term.versionId || (prop.projectId !== projectId && !prop.projects.some((x) => x.id === projectId))) throw notFound('Payment term');
      const [id] = await this.fromProposal(tx, a, term.version.proposalId, term.id);
      if (!id) throw new DomainError('ALREADY_SCHEDULED', 'This payment already has an invoice', 409);
      return { invoiceId: id };
    });
  }

  /** The staff user scheduled drafts are recorded against: the actor when staff, else the proposal's author or project owner. */
  private creator(a: AuthContext, fallback: string) {
    return a.portalUserId ? fallback : a.userId;
  }
}

const INV = { id: true, number: true, status: true, totalMinor: true, currency: true, sharedAt: true, visibility: true } as const;
type InvRow = { id: string; number: string | null; status: string; totalMinor: bigint; currency: string; sharedAt: Date | null; visibility: string };
const present = (i: InvRow | null) => (i ? { id: i.id, number: i.number, status: i.status, total: moneyToJson(money(i.totalMinor, i.currency)), shared: i.visibility === 'CLIENT_VISIBLE' } : null);
interface ScheduleRow {
  key: string; source: { type: 'proposal' | 'change'; id: string; label: string }; label: string; share: string | null;
  beforeTax: ReturnType<typeof moneyToJson> | null; billedFromTime: boolean; invoice: ReturnType<typeof present>; termId?: string; changeRequestId?: string;
}
