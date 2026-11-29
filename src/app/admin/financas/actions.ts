"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";
import { createExpense, deleteExpense, setInstallmentAmount, setInstallmentPaid, updateExpense } from "@/server/repositories/expense-repository";
import {
  createRecurringExpense,
  deleteRecurringExpense,
  generateDueRecurringExpenses,
  setRecurringActive,
  updateRecurringExpense,
} from "@/server/repositories/recurring-expense-repository";
import { setCashBalance } from "@/server/repositories/settings-repository";
import { getFinanceCardByName } from "@/server/repositories/finance-card-repository";
import { getCategoryBucket } from "@/server/repositories/finance-category-repository";
import { cardFirstDue } from "@/lib/card-billing";
import { storeDayKey } from "@/lib/store-time";
import { withMutationFallback } from "@/lib/db-fallback";
import type { Expense } from "@/server/types";

const expenseFormSchema = z.object({
  description: z.string().min(2, "Descreva a despesa."),
  category: z.enum(["equipamento", "material", "embalagem", "operacional"]),
  categoryId: z.string().max(60).optional(),
  quantity: z.number().min(0).optional(),
  unitValue: z.number().min(0).optional(),
  totalValue: z.number("Informe um valor válido.").min(0.01, "Informe um valor maior que zero."),
  purchaseDate: z.string().min(1, "Informe a data da compra."),
  notes: z.string().optional(),
  paymentMethod: z.enum(["pix", "dinheiro", "debito", "cartao", "boleto"]).optional(),
  cardName: z.string().trim().max(40, "O nome do cartão passa de 40 letras.").optional(),
  installments: z.number().int("Use um número inteiro de parcelas.").min(1, "Use pelo menos 1 parcela.").max(60, "No máximo 60 parcelas.").optional(),
  firstDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida para a 1ª parcela.")
    .optional()
    .or(z.literal("")),
}).refine((data) => data.paymentMethod !== "boleto" || Boolean(data.firstDueDate), { message: "Informe o vencimento do boleto.", path: ["firstDueDate"] });

/** As telas de Finanças são abas (Visão geral, A pagar, A receber, Caixa, Resultado): qualquer mudança atualiza todas. */
function refreshFinance() {
  revalidatePath("/admin/financas", "layout");
}

export type ExpenseFormInput = z.infer<typeof expenseFormSchema>;

/**
 * Completa o que o formulário não manda: o grupo do resultado vem da categoria escolhida (assim os dois nunca discordam) e, numa compra
 * no cartão sem vencimento informado, o vencimento sai do dia de fechamento e de vencimento do cartão cadastrado.
 */
async function resolveExpense(data: ExpenseFormInput) {
  const base = normalizeExpense(data);
  let category = base.category;
  let categoryId: string | undefined;
  if (data.categoryId) {
    const bucket = await getCategoryBucket(data.categoryId);
    if (bucket) {
      category = bucket;
      categoryId = data.categoryId;
    }
  }
  let firstDueDate = base.firstDueDate;
  if (base.paymentMethod === "cartao" && !firstDueDate && base.cardName) {
    const card = await getFinanceCardByName(base.cardName);
    if (card?.dueDay) firstDueDate = cardFirstDue(base.purchaseDate.slice(0, 10), card);
  }
  return { ...base, category, categoryId, firstDueDate };
}
export type ExpenseMutationResult = { success: true; expense: Expense } | { success: false; error: string };

/**
 * Arruma o que veio do formulário: o vencimento só vale para compra parcelada ou no cartão (fatura), o nome do cartão só para cartão,
 * e parcelas só fazem sentido no cartão (Pix, dinheiro e débito são à vista).
 */
function normalizeExpense(data: ExpenseFormInput) {
  const method = data.paymentMethod;
  const installments = method && method !== "cartao" ? 1 : (data.installments ?? 1);
  // Boleto tem vencimento próprio: fica em A pagar até ser marcado como pago.
  const scheduled = installments > 1 || method === "cartao" || method === "boleto";
  const card = data.cardName?.trim();
  return {
    description: data.description,
    category: data.category,
    quantity: data.quantity,
    unitValue: data.unitValue,
    totalValue: data.totalValue,
    purchaseDate: data.purchaseDate,
    notes: data.notes?.trim() ? data.notes : undefined,
    installments,
    firstDueDate: scheduled && data.firstDueDate ? data.firstDueDate : undefined,
    paymentMethod: method,
    cardName: method === "cartao" && card ? card : undefined,
  };
}

export async function createExpenseAction(input: ExpenseFormInput): Promise<ExpenseMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }

  const parsed = expenseFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const result = await withMutationFallback(async () => {
    const expense = await createExpense(await resolveExpense(parsed.data));
    return { success: true, expense } as ExpenseMutationResult;
  });
  if (result.success) refreshFinance();
  return result;
}

/** Corrige uma despesa já lançada (qualquer campo, inclusive passar de à vista para parcelada). */
export async function updateExpenseAction(id: string, input: ExpenseFormInput): Promise<ExpenseMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }

  const parsed = expenseFormSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const result = await withMutationFallback(async () => {
    return updateExpense(id, await resolveExpense(parsed.data));
  });
  if (result.success) refreshFinance();
  return result;
}

/**
 * Marca uma parcela como paga antes do vencimento (o dinheiro sai do caixa na data informada, por padrão hoje) ou desfaz a marcação.
 * Parcela que já venceu conta como paga sozinha, então só as futuras precisam disso.
 */
export async function setInstallmentPaidAction(id: string, number: number, paid: boolean, paidOn?: string): Promise<ExpenseMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  const today = storeDayKey(new Date());
  const day = paidOn || today;
  if (paid && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(new Date(`${day}T00:00:00.000Z`).getTime()))) {
    return { success: false, error: "Informe uma data válida." };
  }
  if (paid && day > today) return { success: false, error: "A data do pagamento não pode ser no futuro." };

  const result = await withMutationFallback(() => setInstallmentPaid(id, number, paid ? day : null));
  if (result.success) {
    refreshFinance();
    revalidatePath("/admin");
  }
  return result;
}

/** Ajusta o valor real de uma parcela (juros, entrada diferente) ou volta ao valor calculado (amount = null). */
export async function setInstallmentAmountAction(id: string, number: number, amount: number | null): Promise<ExpenseMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000)) return { success: false, error: "Informe um valor válido." };

  const result = await withMutationFallback(() => setInstallmentAmount(id, number, amount));
  if (result.success) {
    refreshFinance();
    revalidatePath("/admin");
  }
  return result;
}

export type DeleteExpenseMutationResult = { success: true } | { success: false; error: string };

export async function deleteExpenseAction(id: string): Promise<DeleteExpenseMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }

  const result = await withMutationFallback(() => deleteExpense(id));
  if (result.success) refreshFinance();
  return result;
}

const recurringSchema = z.object({
  description: z.string().trim().min(2, "Descreva a despesa."),
  category: z.enum(["equipamento", "material", "embalagem", "operacional"]),
  categoryId: z.string().max(60).optional(),
  amount: z.number("Informe um valor válido.").min(0.01, "Informe um valor maior que zero.").max(10_000_000, "Valor alto demais."),
  dayOfMonth: z.number("Informe o dia do mês.").int("Use um dia inteiro.").min(1, "O dia vai de 1 a 31.").max(31, "O dia vai de 1 a 31."),
  startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Informe o mês em que começa."),
});

export type RecurringFormInput = z.infer<typeof recurringSchema>;
export type RecurringMutationResult = { success: true } | { success: false; error: string };

async function requireAdmin(): Promise<RecurringMutationResult> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") return { success: false, error: "Acesso restrito ao administrador." };
  return { success: true };
}

/** O grupo do resultado vem da categoria escolhida (assim os dois nunca discordam). */
async function withBucket<T extends { category: Expense["category"]; categoryId?: string }>(data: T): Promise<T> {
  if (!data.categoryId) return data;
  const bucket = await getCategoryBucket(data.categoryId);
  return bucket ? { ...data, category: bucket } : { ...data, categoryId: undefined };
}

/** Cria uma despesa que se repete todo mês e já lança as que venceram desde o mês de início. */
export async function createRecurringExpenseAction(input: RecurringFormInput): Promise<RecurringMutationResult> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = recurringSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(async () => {
    await createRecurringExpense(await withBucket(parsed.data));
    await generateDueRecurringExpenses(storeDayKey(new Date()));
    return { success: true } as RecurringMutationResult;
  });
  if (result.success) refreshFinance();
  return result;
}

export async function updateRecurringExpenseAction(id: string, input: RecurringFormInput): Promise<RecurringMutationResult> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = recurringSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(async () => {
    const updated = await updateRecurringExpense(id, await withBucket(parsed.data));
    if (!updated) return { success: false, error: "Despesa recorrente não encontrada." } as RecurringMutationResult;
    await generateDueRecurringExpenses(storeDayKey(new Date()));
    return { success: true } as RecurringMutationResult;
  });
  if (result.success) refreshFinance();
  return result;
}

/** Pausa ou retoma a despesa recorrente. Ao retomar, os meses em que ficou pausada não são lançados de volta. */
export async function setRecurringActiveAction(id: string, active: boolean): Promise<RecurringMutationResult> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const result = await withMutationFallback(async () => {
    const ok = await setRecurringActive(id, active, storeDayKey(new Date()));
    if (!ok) return { success: false, error: "Despesa recorrente não encontrada." } as RecurringMutationResult;
    return { success: true } as RecurringMutationResult;
  });
  if (result.success) refreshFinance();
  return result;
}

export async function deleteRecurringExpenseAction(id: string): Promise<RecurringMutationResult> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const result = await withMutationFallback(async () => {
    await deleteRecurringExpense(id);
    return { success: true } as RecurringMutationResult;
  });
  if (result.success) refreshFinance();
  return result;
}

/** Informa quanto há em conta e a partir de que dia vendas pagas e despesas passam a mexer no "Em caixa". */
export async function saveCashBalanceAction(balance: number, date: string): Promise<{ success: true } | { success: false; error: string }> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  if (!Number.isFinite(balance) || Math.abs(balance) > 100_000_000) return { success: false, error: "Informe um valor válido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00.000Z`).getTime())) {
    return { success: false, error: "Informe uma data válida." };
  }
  if (date > storeDayKey(new Date())) return { success: false, error: "A data não pode ser no futuro." };
  const result = await withMutationFallback(async () => {
    await setCashBalance(Math.round(balance * 100) / 100, date);
    return { success: true as const };
  });
  if (result.success) {
    refreshFinance();
    revalidatePath("/admin");
  }
  return result;
}

/** Marca de uma vez todas as parcelas de uma fatura (um cartão em um mês) como pagas no dia informado. */
export async function payInvoiceAction(items: { id: string; number: number }[], paidOn: string): Promise<{ success: true; count: number } | { success: false; error: string }> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) return { success: false, error: "Nenhuma parcela para pagar." };
  const today = storeDayKey(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(new Date(`${paidOn}T00:00:00.000Z`).getTime())) return { success: false, error: "Informe uma data válida." };
  if (paidOn > today) return { success: false, error: "A data do pagamento não pode ser no futuro." };

  let count = 0;
  for (const item of items) {
    if (typeof item?.id !== "string" || !Number.isInteger(item.number)) return { success: false, error: "Parcela inválida." };
    const result = await withMutationFallback(() => setInstallmentPaid(item.id, item.number, paidOn));
    if (!result.success) {
      if (count > 0) refreshFinance();
      return { success: false, error: result.error };
    }
    count += 1;
  }
  refreshFinance();
  revalidatePath("/admin");
  return { success: true, count };
}
