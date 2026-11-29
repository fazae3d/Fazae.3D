import { round2 } from "@/lib/money";
import { addDaysToDay, type PayableRow } from "@/lib/installments";

export const PAYABLE_FILTERS = [
  { key: "abertas", label: "Em aberto" },
  { key: "atrasadas", label: "Atrasadas" },
  { key: "hoje", label: "Vencem hoje" },
  { key: "7dias", label: "Próximos 7 dias" },
  { key: "mes", label: "Este mês" },
  { key: "pagas", label: "Pagas" },
] as const;

export type PayableFilterKey = (typeof PAYABLE_FILTERS)[number]["key"];

export function parsePayableFilter(value: unknown): PayableFilterKey {
  return PAYABLE_FILTERS.some((f) => f.key === value) ? (value as PayableFilterKey) : "abertas";
}

/** A linha entra neste filtro? "Este mês" mostra tudo que vence no mês de hoje, pago ou não. */
export function payableMatches(row: PayableRow, key: PayableFilterKey, today: string): boolean {
  switch (key) {
    case "abertas":
      return !row.paid;
    case "atrasadas":
      return !row.paid && row.day < today;
    case "hoje":
      return !row.paid && row.day === today;
    case "7dias":
      return !row.paid && row.day >= today && row.day <= addDaysToDay(today, 7);
    case "mes":
      return row.day.slice(0, 7) === today.slice(0, 7);
    case "pagas":
      return row.paid;
  }
}

export type PayableStatus = "paga" | "atrasada" | "hoje" | "aberta";

export function payableStatus(row: PayableRow, today: string): PayableStatus {
  if (row.paid) return "paga";
  if (row.day < today) return "atrasada";
  if (row.day === today) return "hoje";
  return "aberta";
}

export type PayableCount = { count: number; total: number };

/** Quantas contas e quanto somam em cada filtro (para os números nos botões de filtro). */
export function payableCounts(rows: PayableRow[], today: string): Record<PayableFilterKey, PayableCount> {
  const result = {} as Record<PayableFilterKey, PayableCount>;
  for (const { key } of PAYABLE_FILTERS) {
    const matching = rows.filter((r) => payableMatches(r, key, today));
    result[key] = { count: matching.length, total: round2(matching.reduce((sum, r) => sum + r.amount, 0)) };
  }
  return result;
}

/** Ordem de cada filtro: o que vence primeiro vem primeiro; nas pagas, as mais recentes primeiro. */
export function sortPayables(rows: PayableRow[], key: PayableFilterKey): PayableRow[] {
  const sorted = [...rows];
  if (key === "pagas") return sorted.sort((a, b) => (b.paidOn ?? b.day).localeCompare(a.paidOn ?? a.day));
  return sorted.sort((a, b) => a.day.localeCompare(b.day) || a.description.localeCompare(b.description));
}

export type CardInvoice = {
  /** Nome do cartão; "Cartão sem nome" para compras sem o nome informado. */
  card: string;
  named: boolean;
  month: string;
  total: number;
  rows: PayableRow[];
};

export const UNNAMED_CARD = "Cartão sem nome";

/** Contas ainda não pagas e com cronograma, agrupadas por cartão e mês de vencimento (a fatura de cada cartão em cada mês). */
export function cardInvoices(rows: PayableRow[]): CardInvoice[] {
  const groups = new Map<string, CardInvoice>();
  for (const row of rows) {
    if (row.paid || row.simple) continue;
    const name = row.cardName?.trim();
    const card = name || UNNAMED_CARD;
    const month = row.day.slice(0, 7);
    const key = `${month}|${card}`;
    const group = groups.get(key) ?? { card, named: Boolean(name), month, total: 0, rows: [] };
    group.rows.push(row);
    group.total = round2(group.total + row.amount);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.month.localeCompare(b.month) || b.total - a.total);
}
