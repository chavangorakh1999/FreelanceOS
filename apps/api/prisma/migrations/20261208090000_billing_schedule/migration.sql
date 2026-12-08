-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "paymentTermId" UUID;

-- CreateIndex
CREATE INDEX "invoices_paymentTermId_idx" ON "invoices"("paymentTermId");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paymentTermId_fkey" FOREIGN KEY ("paymentTermId") REFERENCES "proposal_payment_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One live invoice per payment term: a term is billed once (a voided invoice frees it to be drafted again).
CREATE UNIQUE INDEX "invoices_one_live_per_payment_term" ON "invoices"("paymentTermId") WHERE "paymentTermId" IS NOT NULL AND "status" <> 'VOID';

-- A scheduled invoice bills the client and workspace of the proposal its term belongs to, in that proposal's currency.
CREATE OR REPLACE FUNCTION invoice_payment_term_guard() RETURNS trigger AS $$
BEGIN
  IF NEW."paymentTermId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "proposal_payment_terms" t
      JOIN "proposal_versions" v ON v."id" = t."versionId"
      JOIN "proposals" p ON p."id" = v."proposalId"
     WHERE t."id" = NEW."paymentTermId" AND p."workspaceId" = NEW."workspaceId" AND p."clientId" = NEW."clientId" AND v."currency" = NEW."currency") THEN
    RAISE EXCEPTION 'a scheduled invoice must bill its proposal''s client, in its currency';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER invoice_payment_term_guard BEFORE INSERT OR UPDATE OF "paymentTermId", "clientId", "currency" ON "invoices" FOR EACH ROW EXECUTE FUNCTION invoice_payment_term_guard();
