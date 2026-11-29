import { CATEGORY_LABELS } from "@/lib/finance-stats";
import { round2 } from "@/lib/money";
import type { Expense, ExpenseCategory } from "@/server/types";

/**
 * Os quatro grupos do resultado. Toda categoria de gasto entra em um deles, e é o grupo que decide a conta: material e embalagem são o
 * custo dos produtos, operacional são as despesas do dia a dia e equipamento é investimento (fica fora do lucro).
 */
export const BUCKET_OPTIONS: { value: ExpenseCategory; label: string }[] = [
  { value: "material", label: "Custo do produto: material" },
  { value: "embalagem", label: "Custo do produto: embalagem" },
  { value: "operacional", label: "Despesa operacional" },
  { value: "equipamento", label: "Equipamento (investimento)" },
];

/** Categoria padrão de cada grupo (criadas junto com o cadastro), usada quando o gasto não tem categoria detalhada. */
export const DEFAULT_CATEGORY_ID: Record<ExpenseCategory, string> = {
  material: "fcat_material",
  embalagem: "fcat_embalagem",
  equipamento: "fcat_equipamento",
  operacional: "fcat_outros",
};

export type CategoryLite = { id: string; name: string; bucket: ExpenseCategory; active: boolean };

export function categoryNameMap(categories: { id: string; name: string }[]): Record<string, string> {
  return Object.fromEntries(categories.map((c) => [c.id, c.name]));
}

/** Nome da categoria do gasto: a detalhada, se houver, senão o nome do grupo. */
export function expenseCategoryLabel(expense: Pick<Expense, "category" | "categoryId">, names: Record<string, string>): string {
  return (expense.categoryId ? names[expense.categoryId] : undefined) ?? CATEGORY_LABELS[expense.category];
}

export type CategoryTotal = { key: string; label: string; bucket: ExpenseCategory; total: number };

/** Gastos somados por categoria detalhada (gasto sem categoria entra pelo nome do grupo), do maior para o menor. */
export function categoryBreakdown(expenses: Pick<Expense, "category" | "categoryId" | "totalValue">[], names: Record<string, string>): CategoryTotal[] {
  const totals = new Map<string, CategoryTotal>();
  for (const e of expenses) {
    const named = e.categoryId ? names[e.categoryId] : undefined;
    const key = named ? (e.categoryId as string) : `bucket:${e.category}`;
    const entry = totals.get(key) ?? { key, label: named ?? CATEGORY_LABELS[e.category], bucket: e.category, total: 0 };
    entry.total = round2(entry.total + e.totalValue);
    totals.set(key, entry);
  }
  return [...totals.values()].filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
}
