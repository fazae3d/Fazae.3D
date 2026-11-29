-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentDueDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "categoryId" TEXT;

-- AlterTable
ALTER TABLE "RecurringExpense" ADD COLUMN     "categoryId" TEXT;

-- CreateTable
CREATE TABLE "FinanceCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bucket" "ExpenseCategory" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceCard" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "closingDay" INTEGER,
    "dueDay" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinanceCategory_active_idx" ON "FinanceCategory"("active");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCard_name_key" ON "FinanceCard"("name");

-- CreateIndex
CREATE INDEX "Expense_categoryId_idx" ON "Expense"("categoryId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Categorias iniciais (editáveis em Finanças, Cadastros)
INSERT INTO "FinanceCategory" ("id", "name", "bucket", "sortOrder") VALUES
    ('fcat_material', 'Material e insumos', 'material', 1),
    ('fcat_embalagem', 'Embalagem', 'embalagem', 2),
    ('fcat_equipamento', 'Equipamentos e ferramentas', 'equipamento', 3),
    ('fcat_frete', 'Frete e envios', 'operacional', 4),
    ('fcat_energia', 'Energia', 'operacional', 5),
    ('fcat_assinaturas', 'Assinaturas e software', 'operacional', 6),
    ('fcat_telefone', 'Internet e telefone', 'operacional', 7),
    ('fcat_marketing', 'Marketing e anúncios', 'operacional', 8),
    ('fcat_impostos', 'Impostos (DAS do MEI)', 'operacional', 9),
    ('fcat_taxas', 'Taxas e tarifas', 'operacional', 10),
    ('fcat_manutencao', 'Manutenção e peças', 'operacional', 11),
    ('fcat_outros', 'Outras despesas', 'operacional', 12);

-- Gastos já lançados: cada um recebe a categoria padrão do seu grupo, e os que têm nome claro recebem a categoria certa
UPDATE "Expense" SET "categoryId" = CASE "category"
    WHEN 'material' THEN 'fcat_material'
    WHEN 'embalagem' THEN 'fcat_embalagem'
    WHEN 'equipamento' THEN 'fcat_equipamento'
    ELSE 'fcat_outros' END;

UPDATE "Expense" SET "categoryId" = 'fcat_assinaturas' WHERE "category" = 'operacional' AND "description" ILIKE '%vercel%';
UPDATE "Expense" SET "categoryId" = 'fcat_energia' WHERE "category" = 'operacional' AND "description" ILIKE 'energia%';
UPDATE "Expense" SET "categoryId" = 'fcat_telefone' WHERE "category" = 'operacional' AND "description" ILIKE '%chip%';
UPDATE "RecurringExpense" SET "categoryId" = CASE "category"
    WHEN 'material' THEN 'fcat_material'
    WHEN 'embalagem' THEN 'fcat_embalagem'
    WHEN 'equipamento' THEN 'fcat_equipamento'
    ELSE 'fcat_outros' END;
