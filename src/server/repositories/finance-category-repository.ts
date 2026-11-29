import { db } from "../db";
import type { ExpenseCategory } from "../types";

export type FinanceCategory = {
  id: string;
  name: string;
  bucket: ExpenseCategory;
  active: boolean;
  sortOrder: number;
  /** Quantos gastos e gastos recorrentes usam esta categoria. */
  usage: number;
};

export async function getAllFinanceCategories(): Promise<FinanceCategory[]> {
  const rows = await db.financeCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { expenses: true, recurring: true } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, bucket: r.bucket as ExpenseCategory, active: r.active, sortOrder: r.sortOrder, usage: r._count.expenses + r._count.recurring }));
}

export type CategoryResult = { success: true } | { success: false; error: string };

async function nameTaken(name: string, exceptId?: string) {
  const found = await db.financeCategory.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  return Boolean(found);
}

export async function createFinanceCategory(input: { name: string; bucket: ExpenseCategory }): Promise<CategoryResult> {
  if (await nameTaken(input.name)) return { success: false, error: "Já existe uma categoria com esse nome." };
  const last = await db.financeCategory.aggregate({ _max: { sortOrder: true } });
  await db.financeCategory.create({ data: { name: input.name, bucket: input.bucket, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  return { success: true };
}

/**
 * Edita a categoria. Mudou o grupo do resultado: os gastos que usam a categoria acompanham (o grupo de cada gasto precisa continuar
 * igual ao da categoria dele, senão o resultado soma no lugar errado).
 */
export async function updateFinanceCategory(id: string, input: { name: string; bucket: ExpenseCategory; active: boolean }): Promise<CategoryResult> {
  const existing = await db.financeCategory.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Categoria não encontrada." };
  if (await nameTaken(input.name, id)) return { success: false, error: "Já existe uma categoria com esse nome." };
  await db.financeCategory.update({ where: { id }, data: { name: input.name, bucket: input.bucket, active: input.active } });
  if (existing.bucket !== input.bucket) {
    await db.expense.updateMany({ where: { categoryId: id }, data: { category: input.bucket } });
    await db.recurringExpense.updateMany({ where: { categoryId: id }, data: { category: input.bucket } });
  }
  return { success: true };
}

/** Só apaga categoria sem nenhum gasto: as em uso se desativam (somem das escolhas, mas o histórico continua). */
export async function deleteFinanceCategory(id: string): Promise<CategoryResult> {
  const row = await db.financeCategory.findUnique({ where: { id }, include: { _count: { select: { expenses: true, recurring: true } } } });
  if (!row) return { success: false, error: "Categoria não encontrada." };
  if (row._count.expenses + row._count.recurring > 0) return { success: false, error: "Esta categoria tem gastos lançados. Desative em vez de apagar." };
  await db.financeCategory.delete({ where: { id } });
  return { success: true };
}

/** Grupo do resultado de uma categoria (usado ao salvar um gasto, para o grupo acompanhar a categoria escolhida). */
export async function getCategoryBucket(id: string): Promise<ExpenseCategory | null> {
  const row = await db.financeCategory.findUnique({ where: { id }, select: { bucket: true } });
  return (row?.bucket as ExpenseCategory | undefined) ?? null;
}
