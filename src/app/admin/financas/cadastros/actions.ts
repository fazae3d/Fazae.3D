"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";
import { withMutationFallback } from "@/lib/db-fallback";
import { logAdminAction } from "@/server/audit";
import { createFinanceCard, deleteFinanceCard, updateFinanceCard } from "@/server/repositories/finance-card-repository";
import { createFinanceCategory, deleteFinanceCategory, updateFinanceCategory } from "@/server/repositories/finance-category-repository";
import { setExpenseCardName } from "@/server/repositories/expense-repository";
import { setOrderPaymentDueDate } from "@/server/repositories/order-repository";

type Result = { success: true } | { success: false; error: string };

async function requireAdmin(): Promise<Result> {
  const session = await auth();
  if (!ADMIN_AUTH_DISABLED && session?.user?.role !== "admin") return { success: false, error: "Acesso restrito ao administrador." };
  return { success: true };
}

/** As telas de Finanças são abas: qualquer mudança atualiza todas. */
function refreshFinance() {
  revalidatePath("/admin/financas", "layout");
}

const bucketSchema = z.enum(["material", "embalagem", "operacional", "equipamento"], { message: "Escolha em qual grupo do resultado ela entra." });
const categorySchema = z.object({
  name: z.string().trim().min(2, "Dê um nome à categoria.").max(60, "O nome passa de 60 letras."),
  bucket: bucketSchema,
});
const dayField = z.number("Informe um dia do mês.").int("Use um dia inteiro.").min(1, "O dia vai de 1 a 31.").max(31, "O dia vai de 1 a 31.");
const cardSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome ao cartão.").max(40, "O nome passa de 40 letras."),
  closingDay: dayField.optional(),
  dueDay: dayField.optional(),
});

export async function createCategoryAction(input: z.infer<typeof categorySchema>): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(() => createFinanceCategory(parsed.data));
  if (result.success) refreshFinance();
  return result;
}

export async function updateCategoryAction(id: string, input: z.infer<typeof categorySchema> & { active: boolean }): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(() => updateFinanceCategory(id, { ...parsed.data, active: Boolean(input.active) }));
  if (result.success) refreshFinance();
  return result;
}

export async function deleteCategoryAction(id: string): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const result = await withMutationFallback(() => deleteFinanceCategory(id));
  if (result.success) refreshFinance();
  return result;
}

export async function createCardAction(input: z.infer<typeof cardSchema>): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(() => createFinanceCard(parsed.data));
  if (result.success) refreshFinance();
  return result;
}

export async function updateCardAction(id: string, input: z.infer<typeof cardSchema> & { active: boolean }): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const result = await withMutationFallback(() => updateFinanceCard(id, { ...parsed.data, active: Boolean(input.active) }));
  if (result.success) refreshFinance();
  return result;
}

export async function deleteCardAction(id: string): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const result = await withMutationFallback(() => deleteFinanceCard(id));
  if (result.success) refreshFinance();
  return result;
}

/** Informa o cartão de uma compra que ficou sem nome (só o nome: parcelas e vencimentos não mudam). */
export async function setExpenseCardAction(id: string, cardName: string): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  const name = cardName.trim();
  if (!name || name.length > 40) return { success: false, error: "Escolha um cartão." };
  const result = await withMutationFallback(() => setExpenseCardName(id, name));
  if (!result.success) return result;
  await logAdminAction("gasto.cartao", "Expense", id, { cartao: name });
  refreshFinance();
  return { success: true };
}

/** Combina o dia em que o cliente vai pagar o saldo de um pedido (vazio limpa a data). */
export async function setOrderPaymentDueAction(orderId: string, day: string | null): Promise<Result> {
  const denied = await requireAdmin();
  if (!denied.success) return denied;
  if (day !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(new Date(`${day}T00:00:00.000Z`).getTime()))) return { success: false, error: "Informe uma data válida." };
  const done = await withMutationFallback(async () => ({ success: (await setOrderPaymentDueDate(orderId, day)) as boolean }));
  if (!done.success) return { success: false, error: "Pedido não encontrado." };
  await logAdminAction("pedido.vencimento", "Order", orderId, { dia: day ?? "sem data" });
  refreshFinance();
  return { success: true };
}
