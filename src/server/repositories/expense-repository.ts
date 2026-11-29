import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import type { Expense, ExpenseCategory } from "../types";

/** Valor guardado de uma parcela paga: "AAAA-MM-DD" (antigo) ou "AAAA-MM-DD|2026-11-01T18:03:00.000Z" (dia e hora em que foi marcada). */
const PAID_VALUE = /^\d{4}-\d{2}-\d{2}(\|\d{4}-\d{2}-\d{2}T[\d:.]+Z)?$/;

/** Lê o JSON salvo (número da parcela → valor) ignorando o que não tiver o formato esperado. */
function parsePaidRaw(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>).filter(([k, v]) => /^\d+$/.test(k) && typeof v === "string" && PAID_VALUE.test(v));
  return entries.length > 0 ? (Object.fromEntries(entries) as Record<string, string>) : undefined;
}

/** Separa o dia (paidInstallments) da hora em que foi marcada (paidInstallmentsAt). */
function splitPaid(raw: Record<string, string> | undefined) {
  if (!raw) return { days: undefined, ats: undefined };
  const days: Record<string, string> = {};
  const ats: Record<string, string> = {};
  for (const [n, value] of Object.entries(raw)) {
    const [day, at] = value.split("|");
    days[n] = day;
    if (at) ats[n] = at;
  }
  return { days, ats: Object.keys(ats).length > 0 ? ats : undefined };
}

/** Lê o JSON salvo (número da parcela → valor ajustado) ignorando o que não tiver o formato esperado. */
function parseAmounts(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>).filter(([k, v]) => /^\d+$/.test(k) && typeof v === "number" && Number.isFinite(v) && v >= 0);
  return entries.length > 0 ? (Object.fromEntries(entries) as Record<string, number>) : undefined;
}

function toExpense(row: {
  id: string;
  description: string;
  category: string;
  quantity: number | null;
  unitValue: number | null;
  totalValue: number;
  purchaseDate: Date;
  notes: string | null;
  installments: number;
  firstDueDate: Date | null;
  paidInstallments: unknown;
  paymentMethod: string | null;
  cardName: string | null;
  installmentAmounts: unknown;
  categoryId: string | null;
  createdAt: Date;
}): Expense {
  return {
    id: row.id,
    description: row.description,
    category: row.category as ExpenseCategory,
    quantity: row.quantity ?? undefined,
    unitValue: row.unitValue ?? undefined,
    totalValue: row.totalValue,
    purchaseDate: row.purchaseDate.toISOString(),
    notes: row.notes ?? undefined,
    installments: row.installments,
    firstDueDate: row.firstDueDate?.toISOString(),
    paidInstallments: splitPaid(parsePaidRaw(row.paidInstallments)).days,
    paidInstallmentsAt: splitPaid(parsePaidRaw(row.paidInstallments)).ats,
    paymentMethod: row.paymentMethod ?? undefined,
    cardName: row.cardName ?? undefined,
    installmentAmounts: parseAmounts(row.installmentAmounts),
    categoryId: row.categoryId ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getAllExpenses(): Promise<Expense[]> {
  const rows = await db.expense.findMany({ orderBy: { purchaseDate: "desc" } });
  return rows.map(toExpense);
}

export type CreateExpenseInput = {
  description: string;
  category: ExpenseCategory;
  quantity?: number;
  unitValue?: number;
  totalValue: number;
  purchaseDate: string;
  notes?: string;
  installments?: number;
  firstDueDate?: string;
  paymentMethod?: string;
  cardName?: string;
  categoryId?: string;
};

export async function createExpense(input: CreateExpenseInput): Promise<Expense> {
  const row = await db.expense.create({
    data: {
      ...input,
      purchaseDate: new Date(input.purchaseDate),
      firstDueDate: input.firstDueDate ? new Date(input.firstDueDate) : undefined,
    },
  });
  return toExpense(row);
}

export type UpdateExpenseResult = { success: true; expense: Expense } | { success: false; error: string };

/**
 * Edita a compra. Parcelas já marcadas como pagas continuam marcadas (as que passarem do novo total saem). Valores ajustados de
 * parcelas só valem para o mesmo valor total e o mesmo número de parcelas: mudou um dos dois, voltam ao cálculo normal.
 */
export async function updateExpense(id: string, input: CreateExpenseInput): Promise<UpdateExpenseResult> {
  const existing = await db.expense.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Despesa não encontrada." };
  const count = Math.max(1, input.installments ?? 1);
  const hasDue = Boolean(input.firstDueDate);
  const scheduled = count > 1 || hasDue || input.paymentMethod === "cartao";
  const kept = Object.fromEntries(Object.entries(parsePaidRaw(existing.paidInstallments) ?? {}).filter(([n]) => scheduled && Number(n) <= count));
  const sameShape = existing.totalValue === input.totalValue && existing.installments === count;
  const amounts = sameShape ? parseAmounts(existing.installmentAmounts) : undefined;
  const row = await db.expense.update({
    where: { id },
    data: {
      description: input.description,
      category: input.category,
      categoryId: input.categoryId ?? null,
      quantity: input.quantity ?? null,
      unitValue: input.unitValue ?? null,
      totalValue: input.totalValue,
      purchaseDate: new Date(input.purchaseDate),
      notes: input.notes ?? null,
      installments: count,
      firstDueDate: scheduled && input.firstDueDate ? new Date(input.firstDueDate) : null,
      paymentMethod: input.paymentMethod ?? null,
      cardName: input.paymentMethod === "cartao" ? (input.cardName ?? null) : null,
      paidInstallments: Object.keys(kept).length > 0 ? kept : Prisma.DbNull,
      installmentAmounts: amounts ? amounts : Prisma.DbNull,
    },
  });
  return { success: true, expense: toExpense(row) };
}

/** Marca (paidOn = dia) ou desmarca (paidOn = null) o pagamento antecipado de uma parcela. */
export async function setInstallmentPaid(id: string, number: number, paidOn: string | null): Promise<UpdateExpenseResult> {
  const existing = await db.expense.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Despesa não encontrada." };
  if (!Number.isInteger(number) || number < 1 || number > existing.installments) return { success: false, error: "Parcela inexistente." };
  const paid = { ...(parsePaidRaw(existing.paidInstallments) ?? {}) };
  // Guarda também a hora em que foi marcada: o Em caixa usa isso para não contar o que já estava no saldo informado.
  if (paidOn) paid[String(number)] = `${paidOn}|${new Date().toISOString()}`;
  else delete paid[String(number)];
  const row = await db.expense.update({
    where: { id },
    data: { paidInstallments: Object.keys(paid).length > 0 ? paid : Prisma.DbNull },
  });
  return { success: true, expense: toExpense(row) };
}

/** Ajusta o valor real de uma parcela (juros, entrada diferente) ou volta ao valor calculado (amount = null). */
export async function setInstallmentAmount(id: string, number: number, amount: number | null): Promise<UpdateExpenseResult> {
  const existing = await db.expense.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Despesa não encontrada." };
  if (!Number.isInteger(number) || number < 1 || number > existing.installments) return { success: false, error: "Parcela inexistente." };
  const amounts = { ...(parseAmounts(existing.installmentAmounts) ?? {}) };
  if (amount === null) delete amounts[String(number)];
  else amounts[String(number)] = Math.round(amount * 100) / 100;
  const row = await db.expense.update({
    where: { id },
    data: { installmentAmounts: Object.keys(amounts).length > 0 ? amounts : Prisma.DbNull },
  });
  return { success: true, expense: toExpense(row) };
}

export type DeleteExpenseResult = { success: true } | { success: false; error: string };

export async function deleteExpense(id: string): Promise<DeleteExpenseResult> {
  const existing = await db.expense.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Despesa não encontrada." };
  await db.expense.delete({ where: { id } });
  return { success: true };
}

/** Informa (ou limpa) o cartão de uma compra já lançada, sem mexer em mais nada (vencimentos e parcelas ficam como estão). */
export async function setExpenseCardName(id: string, cardName: string | null): Promise<UpdateExpenseResult> {
  const existing = await db.expense.findUnique({ where: { id } });
  if (!existing) return { success: false, error: "Despesa não encontrada." };
  const row = await db.expense.update({ where: { id }, data: { cardName: cardName?.trim() || null } });
  return { success: true, expense: toExpense(row) };
}
