import { CHANNEL_LABELS } from "@/lib/channels";
import { cashStatement, type ReceiptEvent } from "@/lib/cash-flow";
import { BUCKET_OPTIONS, expenseCategoryLabel } from "@/lib/finance-categories";
import { isConfirmed, monthlyResults } from "@/lib/finance-stats";
import { paymentMethodLabel, type CashOutflowRow } from "@/lib/installments";
import { round2 } from "@/lib/money";
import { storeDayKey } from "@/lib/store-time";
import type { Expense, Order } from "@/server/types";

export const EXPORT_KINDS = [
  { key: "resumo", label: "Resumo mês a mês", hint: "Receita, custos, despesas e lucro de cada mês, com a receita acumulada no ano (útil para a declaração anual do MEI)." },
  { key: "vendas", label: "Vendas", hint: "Uma linha por venda, com o total, o que já foi recebido e o saldo." },
  { key: "despesas", label: "Despesas", hint: "Uma linha por compra, com categoria, forma de pagamento, cartão e parcelas." },
  { key: "caixa", label: "Extrato do caixa", hint: "Cada entrada e saída de dinheiro, no dia em que aconteceu." },
] as const;

export type ExportKind = (typeof EXPORT_KINDS)[number]["key"];

export function parseExportKind(value: unknown): ExportKind | null {
  return EXPORT_KINDS.find((k) => k.key === value)?.key ?? null;
}

export type ExportPeriod = { kind: "all" } | { kind: "month"; key: string } | { kind: "year"; year: string };

/** O período vem da URL: `mes=2026-11` ou `ano=2026`; sem nenhum dos dois, tudo. Valor fora do formato é ignorado. */
export function parsePeriod(mes?: string | null, ano?: string | null): ExportPeriod {
  if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return { kind: "month", key: mes };
  if (ano && /^\d{4}$/.test(ano)) return { kind: "year", year: ano };
  return { kind: "all" };
}

/** O dia (AAAA-MM-DD) cai no período? */
export function inPeriod(day: string, period: ExportPeriod): boolean {
  if (period.kind === "month") return day.slice(0, 7) === period.key;
  if (period.kind === "year") return day.slice(0, 4) === period.year;
  return true;
}

export function periodSlug(period: ExportPeriod): string {
  return period.kind === "month" ? period.key : period.kind === "year" ? period.year : "tudo";
}

export type ExportTable = { headers: string[]; rows: (string | number | null)[][] };

const br = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** Vendas confirmadas do período (inclui acertos de consignação), com o total, o recebido até hoje e o saldo. */
export function salesTable(orders: Order[], receipts: ReceiptEvent[], period: ExportPeriod): ExportTable {
  const received = new Map<string, number>();
  for (const r of receipts) received.set(r.orderId, round2((received.get(r.orderId) ?? 0) + r.amount));
  const rows = orders
    .filter(isConfirmed)
    .map((o) => ({ order: o, day: storeDayKey(new Date(o.createdAt)) }))
    .filter(({ day }) => inPeriod(day, period))
    .sort((a, b) => a.day.localeCompare(b.day) || a.order.id.localeCompare(b.order.id))
    .map(({ order: o, day }) => {
      const paid = received.get(o.id) ?? 0;
      return [br(day), o.id, CHANNEL_LABELS[o.channel], o.customerName ?? "", paymentMethodLabel(o.paymentMethod) ?? o.paymentMethod, round2(o.total), paid, round2(Math.max(0, o.total - paid)), o.paymentFee ?? 0, o.status];
    });
  return { headers: ["Data", "Pedido", "Canal", "Cliente", "Forma de pagamento", "Total", "Recebido", "Saldo", "Taxa de pagamento", "Status"], rows };
}

/** Despesas do período, pela data da compra. */
export function expensesTable(expenses: Expense[], categoryNames: Record<string, string>, period: ExportPeriod): ExportTable {
  const bucket = (e: Expense) => BUCKET_OPTIONS.find((b) => b.value === e.category)?.label ?? e.category;
  const rows = expenses
    .map((e) => ({ expense: e, day: e.purchaseDate.slice(0, 10) }))
    .filter(({ day }) => inPeriod(day, period))
    .sort((a, b) => a.day.localeCompare(b.day) || a.expense.description.localeCompare(b.expense.description))
    .map(({ expense: e, day }) => [
      br(day),
      e.description,
      expenseCategoryLabel(e, categoryNames),
      bucket(e),
      paymentMethodLabel(e.paymentMethod) ?? "",
      e.cardName ?? "",
      e.installments ?? 1,
      round2(e.totalValue),
      e.notes ?? "",
    ]);
  return { headers: ["Data da compra", "Descrição", "Categoria", "Grupo no resultado", "Forma de pagamento", "Cartão", "Parcelas", "Valor total", "Observações"], rows };
}

/** Entradas e saídas de dinheiro do período, em ordem cronológica (saídas com valor negativo). */
export function cashTable(receipts: ReceiptEvent[], outflows: CashOutflowRow[], categoryNames: Record<string, string>, period: ExportPeriod): ExportTable {
  const rows = cashStatement(receipts, outflows, null, categoryNames)
    .filter((e) => inPeriod(e.day, period))
    .reverse()
    .map((e) => [br(e.day), e.kind === "entrada" ? "Entrada" : "Saída", e.title, e.detail, round2(e.amount)]);
  return { headers: ["Data", "Tipo", "Descrição", "Detalhe", "Valor"], rows };
}

/** Resultado de cada mês do período e a receita acumulada no ano (o faturamento anual é o que o MEI declara). */
export function summaryTable(orders: Order[], expenses: Expense[], receipts: ReceiptEvent[], period: ExportPeriod, now = new Date()): ExportTable {
  const all = monthlyResults(orders, expenses, now, 240).reverse();
  const yearTotal = new Map<string, number>();
  const rows = all
    .map((m) => {
      const year = m.key.slice(0, 4);
      const accumulated = round2((yearTotal.get(year) ?? 0) + m.revenue);
      yearTotal.set(year, accumulated);
      const cashIn = round2(receipts.filter((r) => r.day.slice(0, 7) === m.key).reduce((sum, r) => sum + r.amount, 0));
      return { key: m.key, row: [`${m.key.slice(5, 7)}/${m.key.slice(0, 4)}`, m.revenue, m.fees, m.cogs, m.opex, m.equipment, m.profit, cashIn, accumulated] as (string | number | null)[] };
    })
    .filter(({ key }) => inPeriod(`${key}-01`, period))
    .map(({ row }) => row);
  return { headers: ["Mês", "Receita bruta", "Taxas de pagamento", "Custo dos produtos", "Despesas operacionais", "Equipamento", "Lucro operacional", "Recebido no caixa", "Receita acumulada no ano"], rows };
}
