import type { Expense, ExpenseCategory } from "@/server/types";

export type RecurringSuggestion = {
  description: string;
  amount: number;
  dayOfMonth: number;
  category: ExpenseCategory;
  categoryId?: string;
  /** Meses (AAAA-MM) em que a despesa apareceu. */
  months: string[];
  /** De onde veio a sugestão, para explicar ao dono. */
  reason: string;
};

const MONTH_WORDS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez", "mensal", "mes"];

/** Corta a descrição antes de um travessão ou parêntese (o que vem depois costuma ser detalhe do mês, como "11Kwh"). */
const DETAIL_SEPARATOR = /\s\p{Pd}\s|\(/u;

/** Reduz a descrição ao que identifica a despesa: sem acento, sem mês, sem número e sem o detalhe depois do separador. */
export function recurringKey(description: string): string {
  const base = description.split(DETAIL_SEPARATOR)[0] ?? description;
  return base
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z\s+]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !MONTH_WORDS.includes(word))
    .join(" ")
    .trim();
}

/** Nome para a despesa recorrente: a descrição sem o detalhe e sem o mês ("Energia Nov" vira "Energia"). */
export function recurringLabel(description: string): string {
  const base = description.split(DETAIL_SEPARATOR)[0] ?? description;
  const kept = base.split(/\s+/).filter((word) => {
    const plain = word.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "");
    return plain && !MONTH_WORDS.includes(plain) && !/^\d+$/.test(plain);
  });
  return kept.join(" ").trim() || base.trim();
}

/**
 * Despesas que parecem se repetir todo mês (mesma descrição, sem contar o mês, em pelo menos 2 meses diferentes) e ainda não estão
 * cadastradas como recorrentes. Equipamento e compra parcelada ficam de fora, e as que o sistema mesmo lançou também.
 */
export function suggestRecurring(expenses: Expense[], recurring: { description: string }[]): RecurringSuggestion[] {
  const covered = new Set(recurring.map((r) => recurringKey(r.description)));
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    if (e.category === "equipamento" || (e.installments ?? 1) > 1 || e.notes?.startsWith("Lançada automaticamente")) continue;
    const key = recurringKey(e.description);
    if (!key || covered.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const out: RecurringSuggestion[] = [];
  for (const list of groups.values()) {
    const months = [...new Set(list.map((e) => e.purchaseDate.slice(0, 7)))].sort();
    if (months.length < 2) continue;
    const latest = [...list].sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))[0];
    out.push({
      description: recurringLabel(latest.description),
      amount: latest.totalValue,
      dayOfMonth: Number(latest.purchaseDate.slice(8, 10)),
      category: latest.category,
      categoryId: latest.categoryId,
      months,
      reason: `Lançada em ${months.length} meses seguidos ou próximos`,
    });
  }
  return out.sort((a, b) => b.months.length - a.months.length || b.amount - a.amount);
}
