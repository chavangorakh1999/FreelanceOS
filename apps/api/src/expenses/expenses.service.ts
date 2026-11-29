import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { money, parseMoney, toDecimalString } from '@freelanceos/shared';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth';
import { DomainError, notFound } from '../common/errors';
import { moneyToJson } from '../common/money-dto';
import { PrismaService } from '../prisma/prisma.service';
import { loadProject } from '../projects/access';
import { CreateExpenseDto, ListExpensesQuery, UpdateExpenseDto } from './expenses.dto';

const INCLUDE = {
  project: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
  receipt: { select: { id: true, title: true } },
  invoice: { select: { id: true, number: true, status: true } },
} as const;
type Row = Prisma.ExpenseGetPayload<{ include: typeof INCLUDE }>;
const present = (e: Row) => ({
  id: e.id, date: e.date.toISOString().slice(0, 10), amount: moneyToJson(money(e.amountMinor, e.currency)), category: e.category,
  description: e.description, vendor: e.vendor, billable: e.billable, createdAt: e.createdAt,
  project: e.project ? { id: e.project.id, name: e.project.name, client: e.project.client } : null,
  receipt: e.receipt, invoice: e.invoice,
});
const amountOf = (amount: string, currency: string) => {
  let m;
  try { m = parseMoney(amount, currency); } catch { throw new DomainError('INVALID_AMOUNT', `That amount has too many decimal places for ${currency}`, 422); }
  if (m.amountMinor <= 0n) throw new DomainError('INVALID_AMOUNT', 'The amount must be more than zero', 422);
  return m.amountMinor;
};

/**
 * Money spent, on a project or on the business. Billable project expenses can go on the client's invoice; once they
 * are on one they are locked (edit the invoice instead), and deleting the draft or voiding the invoice releases them.
 */
@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(a: AuthContext, q: ListExpensesQuery) {
    if (q.projectId) await loadProject(this.prisma, a.workspaceId, q.projectId);
    const where: Prisma.ExpenseWhereInput = {
      workspaceId: a.workspaceId,
      ...(q.projectId ? { projectId: q.projectId } : q.project === 'none' ? { projectId: null } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.from || q.to ? { date: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.billing === 'unbilled' ? { billable: true, invoiceId: null } : {}),
    };
    const [items, total, sums] = await Promise.all([
      this.prisma.expense.findMany({ where, include: INCLUDE, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.expense.count({ where }),
      this.prisma.expense.groupBy({ by: ['currency'], where, _sum: { amountMinor: true } }),
    ]);
    return { items: items.map(present), total, page: q.page, pageSize: q.pageSize, totals: sums.map((s) => moneyToJson(money(s._sum.amountMinor ?? 0n, s.currency))) };
  }

  async create(a: AuthContext, dto: CreateExpenseDto) {
    if (dto.projectId) await loadProject(this.prisma, a.workspaceId, dto.projectId);
    if (dto.billable && !dto.projectId) throw new DomainError('NOT_BILLABLE', 'Only an expense on a project can be billed to a client', 422);
    if (dto.receiptDocumentId) await this.receipt(a, dto.receiptDocumentId);
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.expense.create({
        data: {
          workspaceId: a.workspaceId, projectId: dto.projectId ?? null, date: dto.date, amountMinor: amountOf(dto.amount, dto.currency), currency: dto.currency,
          category: dto.category ?? 'OTHER', description: dto.description, vendor: dto.vendor || null, billable: dto.billable ?? false,
          receiptDocumentId: dto.receiptDocumentId ?? null, createdById: a.userId,
        },
        include: INCLUDE,
      });
      await this.audit.record(tx, { workspaceId: a.workspaceId, actorId: a.userId, action: 'expense.recorded', targetType: e.projectId ? 'project' : 'workspace', targetId: e.projectId ?? a.workspaceId, ip: a.ip, metadata: { expenseId: e.id, amountMinor: e.amountMinor.toString(), currency: e.currency } });
      return present(e);
    });
  }

  async update(a: AuthContext, id: string, dto: UpdateExpenseDto) {
    const e = await this.editable(a, id);
    const projectId = dto.projectId === undefined ? e.projectId : dto.projectId;
    if (projectId && projectId !== e.projectId) await loadProject(this.prisma, a.workspaceId, projectId);
    const billable = dto.billable ?? (projectId ? e.billable : false);
    if (billable && !projectId) throw new DomainError('NOT_BILLABLE', 'Only an expense on a project can be billed to a client', 422);
    if (dto.receiptDocumentId) await this.receipt(a, dto.receiptDocumentId);
    const currency = dto.currency ?? e.currency;
    const amountMinor = dto.amount !== undefined ? amountOf(dto.amount, currency) : dto.currency && dto.currency !== e.currency ? amountOf(toDecimalString(money(e.amountMinor, e.currency)), currency) : e.amountMinor;
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.expense.update({
        where: { id },
        data: {
          projectId, billable, currency, amountMinor, date: dto.date, category: dto.category, description: dto.description,
          vendor: dto.vendor === undefined ? undefined : dto.vendor || null, receiptDocumentId: dto.receiptDocumentId,
        },
        include: INCLUDE,
      });
      await this.audit.record(tx, { workspaceId: a.workspaceId, actorId: a.userId, action: 'expense.updated', targetType: u.projectId ? 'project' : 'workspace', targetId: u.projectId ?? a.workspaceId, ip: a.ip, metadata: { expenseId: id } });
      return present(u);
    });
  }

  async remove(a: AuthContext, id: string) {
    const e = await this.editable(a, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.expense.delete({ where: { id } });
      await this.audit.record(tx, { workspaceId: a.workspaceId, actorId: a.userId, action: 'expense.deleted', targetType: e.projectId ? 'project' : 'workspace', targetId: e.projectId ?? a.workspaceId, ip: a.ip, metadata: { expenseId: id, amountMinor: e.amountMinor.toString(), currency: e.currency } });
    });
  }

  /**
   * What a project earned and cost, per currency. "Received" is what clients paid towards its invoices (tax withheld by
   * the client counts as paid) with the tax on those invoices taken out, so GST collected for the government is not profit.
   */
  async profit(a: AuthContext, projectId: string) {
    await loadProject(this.prisma, a.workspaceId, projectId);
    const [income, costs, time] = await Promise.all([
      this.prisma.$queryRaw<{ currency: string; invoiced: bigint; invoiced_net: bigint; received: bigint; received_net: bigint }[]>`
        SELECT i."currency",
               COALESCE(SUM(i."totalMinor"), 0)::bigint AS invoiced,
               COALESCE(SUM(i."totalMinor" - i."taxMinor"), 0)::bigint AS invoiced_net,
               COALESCE(SUM(al.paid), 0)::bigint AS received,
               COALESCE(SUM(CASE WHEN i."totalMinor" > 0 THEN ROUND(al.paid * (i."totalMinor" - i."taxMinor")::numeric / i."totalMinor") ELSE 0 END), 0)::bigint AS received_net
          FROM "invoices" i
          LEFT JOIN LATERAL (SELECT COALESCE(SUM(x."amountMinor" + x."withholdingMinor"), 0) AS paid
                               FROM "payment_allocations" x JOIN "payments" p ON p."id" = x."paymentId"
                              WHERE x."invoiceId" = i."id" AND p."reversedAt" IS NULL) al ON true
         WHERE i."workspaceId" = ${a.workspaceId}::uuid AND i."projectId" = ${projectId}::uuid AND i."status" = 'ISSUED'
         GROUP BY i."currency"`,
      this.prisma.expense.groupBy({ by: ['currency', 'billable'], where: { workspaceId: a.workspaceId, projectId }, _sum: { amountMinor: true } }),
      this.prisma.timeEntry.aggregate({ where: { workspaceId: a.workspaceId, projectId, runningSince: null }, _sum: { minutes: true } }),
    ]);
    const unbilled = await this.prisma.expense.groupBy({ by: ['currency'], where: { workspaceId: a.workspaceId, projectId, billable: true, invoiceId: null }, _sum: { amountMinor: true } });
    const currencies = new Set([...income.map((r) => r.currency), ...costs.map((r) => r.currency)]);
    const minutes = time._sum.minutes ?? 0;
    const m = (v: bigint, c: string) => moneyToJson(money(v, c));
    return {
      minutes,
      currencies: [...currencies].sort().map((c) => {
        const i = income.find((r) => r.currency === c);
        const spent = costs.filter((r) => r.currency === c).reduce((s, r) => s + (r._sum.amountMinor ?? 0n), 0n);
        const received = i?.received_net ?? 0n;
        const profit = received - spent;
        return {
          currency: c, invoiced: m(i?.invoiced_net ?? 0n, c), received: m(received, c), expenses: m(spent, c), profit: m(profit, c),
          unbilledExpenses: m(unbilled.find((u) => u.currency === c)?._sum.amountMinor ?? 0n, c),
          // What each hour logged has earned so far, after costs.
          perHour: minutes > 0 ? m((profit * 60n) / BigInt(minutes), c) : null,
        };
      }),
    };
  }

  // ───────── internals ─────────

  private async editable(a: AuthContext, id: string) {
    const e = await this.prisma.expense.findFirst({ where: { id, workspaceId: a.workspaceId } });
    if (!e) throw notFound('Expense');
    if (e.invoiceId) throw new DomainError('EXPENSE_BILLED', 'This expense is on an invoice. Change the invoice, or delete the draft to release it.', 409);
    return e;
  }

  private async receipt(a: AuthContext, documentId: string) {
    if (!(await this.prisma.document.findFirst({ where: { id: documentId, workspaceId: a.workspaceId }, select: { id: true } }))) throw notFound('Receipt');
  }
}
