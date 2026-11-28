-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('SOFTWARE', 'HOSTING', 'CONTRACTOR', 'HARDWARE', 'TRAVEL', 'MARKETING', 'FEES', 'OFFICE', 'OTHER');

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "projectId" UUID,
    "date" DATE NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "category" "ExpenseCategory" NOT NULL DEFAULT 'OTHER',
    "description" TEXT NOT NULL,
    "vendor" TEXT,
    "billable" BOOLEAN NOT NULL DEFAULT false,
    "receiptDocumentId" UUID,
    "invoiceId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expenses_workspaceId_date_idx" ON "expenses"("workspaceId", "date");

-- CreateIndex
CREATE INDEX "expenses_workspaceId_projectId_date_idx" ON "expenses"("workspaceId", "projectId", "date");

-- CreateIndex
CREATE INDEX "expenses_invoiceId_idx" ON "expenses"("invoiceId");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_receiptDocumentId_fkey" FOREIGN KEY ("receiptDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- An expense is money that left: always more than zero, in a real currency code.
ALTER TABLE "expenses" ADD CONSTRAINT "expense_amount_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expense_currency_code" CHECK ("currency" ~ '^[A-Z]{3}$');

-- Its project, receipt and invoice must be in the same workspace; a rebilled expense goes only on its project's client's invoice.
CREATE OR REPLACE FUNCTION expense_scope_guard() RETURNS trigger AS $$
DECLARE p_client uuid;
BEGIN
  IF NEW."projectId" IS NOT NULL THEN
    SELECT "clientId" INTO p_client FROM "projects" WHERE "id" = NEW."projectId" AND "workspaceId" = NEW."workspaceId";
    IF NOT FOUND THEN RAISE EXCEPTION 'expense project must be in the same workspace'; END IF;
  END IF;
  IF NEW."receiptDocumentId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "documents" WHERE "id" = NEW."receiptDocumentId" AND "workspaceId" = NEW."workspaceId") THEN
    RAISE EXCEPTION 'expense receipt must be in the same workspace';
  END IF;
  IF NEW."invoiceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "invoices" WHERE "id" = NEW."invoiceId" AND "workspaceId" = NEW."workspaceId" AND "clientId" = p_client AND "currency" = NEW."currency") THEN
    RAISE EXCEPTION 'expense can only be billed to its project client, in its currency';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER expense_scope_guard BEFORE INSERT OR UPDATE ON "expenses" FOR EACH ROW EXECUTE FUNCTION expense_scope_guard();
