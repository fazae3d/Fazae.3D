import { db } from "../db";

export type FinanceCard = {
  id: string;
  name: string;
  closingDay?: number;
  dueDay?: number;
  active: boolean;
  /** Quantas compras estão ligadas a este cartão pelo nome. */
  usage: number;
};

export async function getAllFinanceCards(): Promise<FinanceCard[]> {
  const [rows, usage] = await Promise.all([
    db.financeCard.findMany({ orderBy: { name: "asc" } }),
    db.expense.groupBy({ by: ["cardName"], _count: { _all: true }, where: { cardName: { not: null } } }),
  ]);
  const counts = new Map(usage.map((u) => [u.cardName, u._count._all]));
  return rows.map((r) => ({ id: r.id, name: r.name, closingDay: r.closingDay ?? undefined, dueDay: r.dueDay ?? undefined, active: r.active, usage: counts.get(r.name) ?? 0 }));
}

export type CardResult = { success: true } | { success: false; error: string };
type CardInput = { name: string; closingDay?: number; dueDay?: number; active?: boolean };

async function nameTaken(name: string, exceptId?: string) {
  return Boolean(await db.financeCard.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } }));
}

export async function createFinanceCard(input: CardInput): Promise<CardResult> {
  if (await nameTaken(input.name)) return { success: false, error: "Já existe um cartão com esse nome." };
  await db.financeCard.create({ data: { name: input.name, closingDay: input.closingDay ?? null, dueDay: input.dueDay ?? null } });
  return { success: true };
}

/** Edita o cartão. Mudou o nome: as compras já lançadas com o nome antigo acompanham, senão a fatura se perde. */
export async function updateFinanceCard(id: string, input: CardInput): Promise<CardResult> {
  const existing = await db.financeCard.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Cartão não encontrado." };
  if (await nameTaken(input.name, id)) return { success: false, error: "Já existe um cartão com esse nome." };
  await db.financeCard.update({ where: { id }, data: { name: input.name, closingDay: input.closingDay ?? null, dueDay: input.dueDay ?? null, active: input.active ?? existing.active } });
  if (existing.name !== input.name) await db.expense.updateMany({ where: { cardName: existing.name }, data: { cardName: input.name } });
  return { success: true };
}

/** Apagar o cartão não apaga as compras: elas só deixam de ter o dia de fechamento e de vencimento cadastrados. */
export async function deleteFinanceCard(id: string): Promise<CardResult> {
  const result = await db.financeCard.deleteMany({ where: { id } });
  return result.count > 0 ? { success: true } : { success: false, error: "Cartão não encontrado." };
}

export async function getFinanceCardByName(name: string) {
  return db.financeCard.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
}
