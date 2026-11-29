import { formatPrice } from "@/lib/format";
import { round2 } from "@/lib/money";
import type { CashForecast } from "@/lib/cash-flow";
import type { PayableRow } from "@/lib/installments";
import type { MeiProgress } from "@/lib/mei";
import type { ReceivableRow } from "@/lib/receivables";

export type FinanceAlert = {
  id: string;
  level: "danger" | "warning";
  title: string;
  detail?: string;
  href: string;
  action: string;
};

const sum = (rows: { amount: number }[]) => round2(rows.reduce((total, r) => total + r.amount, 0));
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * "Precisa de atenção" da Visão geral: só o que pede uma ação, do mais urgente para o menos. Sem nada a avisar, devolve lista vazia
 * (a tela mostra "tudo em dia").
 */
export function buildFinanceAlerts(input: {
  overdue: PayableRow[];
  dueSoon: PayableRow[];
  dueSoonDays: number;
  lateReceivables: ReceivableRow[];
  forecast: CashForecast | null;
  mei: MeiProgress | null;
  cashConfigured: boolean;
}): FinanceAlert[] {
  const alerts: FinanceAlert[] = [];

  if (!input.cashConfigured) {
    alerts.push({ id: "saldo", level: "warning", title: "Informe quanto você tem em conta", detail: "Sem o saldo inicial o Em caixa e a previsão não funcionam.", href: "/admin/financas/caixa", action: "Informar saldo" });
  }
  if (input.overdue.length > 0) {
    const n = input.overdue.length;
    alerts.push({
      id: "atrasadas",
      level: "danger",
      title: `${n} ${plural(n, "conta atrasada soma", "contas atrasadas somam")} ${formatPrice(sum(input.overdue))}`,
      detail: input.overdue.slice(0, 2).map((r) => r.description).join(" e ") + (n > 2 ? ` e mais ${n - 2}` : ""),
      href: "/admin/financas/pagar?filtro=atrasadas",
      action: "Ver contas",
    });
  }
  if (input.forecast?.firstNegative) {
    const p = input.forecast.firstNegative;
    alerts.push({
      id: "caixa-negativo",
      level: "danger",
      title: `O caixa previsto fica negativo até ${dayLabel(p.to)}`,
      detail: `Só com as contas já lançadas, sobrariam ${formatPrice(p.balance)} nessa semana. Venda nova e recebimentos ainda não contam.`,
      href: "/admin/financas/caixa",
      action: "Ver previsão",
    });
  }
  if (input.dueSoon.length > 0) {
    const n = input.dueSoon.length;
    alerts.push({
      id: "vencendo",
      level: "warning",
      title: `${n} ${plural(n, "conta vence", "contas vencem")} em até ${input.dueSoonDays} ${plural(input.dueSoonDays, "dia", "dias")}: ${formatPrice(sum(input.dueSoon))}`,
      detail: input.dueSoon.slice(0, 2).map((r) => `${r.description} (${dayLabel(r.day)})`).join(", "),
      href: "/admin/financas/pagar?filtro=7dias",
      action: "Ver contas",
    });
  }
  if (input.lateReceivables.length > 0) {
    const n = input.lateReceivables.length;
    const oldest = input.lateReceivables[0];
    alerts.push({
      id: "receber-parado",
      level: "warning",
      title: `${n} ${plural(n, "pedido com saldo parado", "pedidos com saldo parado")}: ${formatPrice(round2(input.lateReceivables.reduce((s, r) => s + r.balance, 0)))}`,
      detail: oldest.dueDay ? `O mais atrasado é o ${oldest.orderId}, combinado para ${dayLabel(oldest.dueDay)}.` : `O mais antigo é o ${oldest.orderId}, em aberto há ${oldest.ageDays} dias.`,
      href: "/admin/financas/receber",
      action: "Cobrar",
    });
  }
  if (input.mei && (input.mei.level === "limite" || input.mei.level === "acima")) {
    alerts.push({
      id: "mei",
      level: input.mei.level === "acima" ? "danger" : "warning",
      title: input.mei.level === "acima" ? `O faturamento de ${input.mei.year} passou do limite do MEI` : `O faturamento de ${input.mei.year} chegou a ${input.mei.pct}% do limite do MEI`,
      detail: input.mei.level === "acima" ? "Converse com seu contador sobre o enquadramento." : `Faltam ${formatPrice(input.mei.remaining)} para o limite de ${formatPrice(input.mei.limit)}.`,
      href: "/admin/financas/resultado",
      action: "Ver detalhes",
    });
  }

  const order = { danger: 0, warning: 1 };
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
}
