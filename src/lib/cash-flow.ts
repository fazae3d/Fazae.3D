import { round2 } from "@/lib/money";
import { receivedAmount } from "@/lib/payment";
import { CATEGORY_LABELS, CONSIGNMENT_ID_PREFIX } from "@/lib/finance-stats";
import { addDaysToDay, paymentMethodLabel, type CashOutflowRow } from "@/lib/installments";
import { storeDayKey } from "@/lib/store-time";
import type { OrderPaymentEvent } from "@/lib/cash";
import type { Order } from "@/server/types";

/** Uma entrada de dinheiro: o que foi recebido de um pedido num dia (e a parte dela que ficou como taxa). */
export type ReceiptEvent = {
  orderId: string;
  customer?: string;
  day: string;
  at: string;
  amount: number;
  fee: number;
  consignment: boolean;
};

/**
 * Entradas de dinheiro de verdade, no dia em que cada valor foi recebido. Segue a mesma regra do "Em caixa" (lib/cash): venda do site
 * conta no dia do pedido quando o pagamento é aprovado; venda lançada no painel conta em cada pagamento registrado (sinal, parcelas);
 * pedido pago antes de existir o registro de pagamentos conta no dia em que foi lançado; acerto de consignação conta na visita.
 * Um pedido nunca contribui com valor negativo, mesmo se um pagamento foi desfeito.
 */
export function receiptEvents(orders: Order[], payments: OrderPaymentEvent[]): ReceiptEvent[] {
  const byOrder = new Map<string, OrderPaymentEvent[]>();
  for (const p of payments) byOrder.set(p.orderId, [...(byOrder.get(p.orderId) ?? []), p]);

  const out: ReceiptEvent[] = [];
  for (const order of orders) {
    if (order.status === "Cancelado") continue;
    const consignment = order.id.startsWith(CONSIGNMENT_ID_PREFIX);
    const raw: { amount: number; at: string }[] = [];
    if (consignment) {
      raw.push({ amount: order.total, at: order.createdAt });
    } else if (order.channel === "online") {
      raw.push({ amount: receivedAmount(order), at: order.createdAt });
    } else {
      const events = byOrder.get(order.id) ?? [];
      const eventsTotal = events.reduce((sum, e) => sum + e.amount, 0);
      const legacy = round2(receivedAmount(order) - eventsTotal);
      if (legacy !== 0) raw.push({ amount: legacy, at: order.createdAt });
      for (const e of events) raw.push({ amount: e.amount, at: e.paidAt });
    }
    const net = round2(raw.reduce((sum, r) => sum + r.amount, 0));
    if (net < 0) raw.push({ amount: -net, at: order.createdAt });
    const feeRate = order.total > 0 ? (order.paymentFee ?? 0) / order.total : 0;
    for (const r of raw) {
      if (r.amount === 0) continue;
      out.push({
        orderId: order.id,
        customer: order.customerName,
        day: storeDayKey(new Date(r.at)),
        at: r.at,
        amount: round2(r.amount),
        fee: round2(r.amount * feeRate),
        consignment,
      });
    }
  }
  return out;
}

export type RealizedMonth = {
  key: string;
  label: string;
  /** Recebido no mês, antes das taxas. */
  inflow: number;
  fees: number;
  /** Pago no mês (à vista, parcelas e faturas pagas ou vencidas). */
  outflow: number;
  /** inflow − fees − outflow. */
  net: number;
};

function lastMonths(count: number, today: string): { key: string; label: string }[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1));
    return { key: date.toISOString().slice(0, 7), label: date.toLocaleDateString("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }) };
  });
}

/** Entrou e saiu em cada mês, pelo dia em que o dinheiro se mexeu (diferente do resultado, que usa o dia da venda e da compra). */
export function realizedCashByMonth(receipts: ReceiptEvent[], outflows: { day: string; amount: number }[], today: string, months = 6): RealizedMonth[] {
  return lastMonths(months, today).map(({ key, label }) => {
    const inflow = round2(receipts.filter((r) => r.day.slice(0, 7) === key).reduce((sum, r) => sum + r.amount, 0));
    const fees = round2(receipts.filter((r) => r.day.slice(0, 7) === key).reduce((sum, r) => sum + r.fee, 0));
    const outflow = round2(outflows.filter((o) => o.day.slice(0, 7) === key).reduce((sum, o) => sum + o.amount, 0));
    return { key, label, inflow, fees, outflow, net: round2(inflow - fees - outflow) };
  });
}

export type StatementEntry = {
  id: string;
  day: string;
  at?: string;
  kind: "entrada" | "saida";
  title: string;
  detail: string;
  /** Positivo na entrada, negativo na saída. */
  amount: number;
};

/** Extrato do caixa: entradas e saídas em ordem cronológica inversa (mais recente primeiro), de um mês ou de tudo. */
export function cashStatement(receipts: ReceiptEvent[], outflows: CashOutflowRow[], month: string | null, categoryNames: Record<string, string> = {}): StatementEntry[] {
  const inMonth = (day: string) => !month || day.slice(0, 7) === month;
  const entries: StatementEntry[] = [
    ...receipts
      .filter((r) => inMonth(r.day))
      .map((r, i) => ({
        id: `in-${r.orderId}-${r.at}-${i}`,
        day: r.day,
        at: r.at,
        kind: "entrada" as const,
        title: r.consignment ? "Acerto de consignação" : `Pedido ${r.orderId}`,
        detail: [r.consignment ? null : r.customer, r.fee > 0 ? `taxa de ${r.fee.toFixed(2).replace(".", ",")}` : null].filter(Boolean).join(" · ") || "Recebimento",
        amount: r.amount,
      })),
    ...outflows
      .filter((o) => inMonth(o.day))
      .map((o, i) => ({
        id: `out-${o.expenseId}-${o.number}-${i}`,
        day: o.day,
        at: o.at,
        kind: "saida" as const,
        title: o.description,
        detail: [
          (o.categoryId ? categoryNames[o.categoryId] : undefined) ?? CATEGORY_LABELS[o.category],
          paymentMethodLabel(o.paymentMethod) ? `${paymentMethodLabel(o.paymentMethod)}${o.cardName ? ` ${o.cardName}` : ""}` : null,
          o.of > 1 ? `parcela ${o.number}/${o.of}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        amount: -o.amount,
      })),
  ];
  return entries.sort((a, b) => b.day.localeCompare(a.day) || (b.at ?? "").localeCompare(a.at ?? ""));
}

export type ForecastPoint = {
  index: number;
  /** Primeiro e último dia da semana (AAAA-MM-DD). */
  from: string;
  to: string;
  /** Contas que vencem nessa semana (na primeira, inclui as atrasadas). */
  due: number;
  /** Recebimentos combinados para essa semana (na primeira, inclui os já combinados para dias que passaram). */
  expected: number;
  /** Saldo no fim da semana, se nada mais entrar. */
  balance: number;
};

export type CashForecast = {
  points: ForecastPoint[];
  /** O pior saldo previsto no período. */
  lowest: ForecastPoint | null;
  /** Primeira semana em que o saldo fica negativo. */
  firstNegative: ForecastPoint | null;
  overdue: number;
  totalDue: number;
};

/**
 * Previsão do saldo semana a semana: parte do que há em caixa hoje e desconta as contas ainda não pagas (as atrasadas contam já na
 * primeira semana). Sem `inflows`, NÃO conta vendas novas nem recebimentos futuros: mostra até onde o caixa segura só com o que já foi
 * lançado. Com `inflows` (saldos de pedidos com data combinada), soma esses recebimentos na semana combinada.
 */
export function projectCash(balance: number, unpaid: { day: string; amount: number }[], today: string, weeks = 8, inflows: { day: string; amount: number }[] = []): CashForecast {
  const points: ForecastPoint[] = [];
  let running = round2(balance);
  for (let w = 0; w < weeks; w += 1) {
    const from = addDaysToDay(today, w * 7);
    const to = addDaysToDay(today, w * 7 + 6);
    const due = round2(unpaid.filter((u) => u.day <= to && (w === 0 || u.day >= from)).reduce((sum, u) => sum + u.amount, 0));
    const expected = round2(inflows.filter((u) => u.day <= to && (w === 0 || u.day >= from)).reduce((sum, u) => sum + u.amount, 0));
    running = round2(running - due + expected);
    points.push({ index: w, from, to, due, expected, balance: running });
  }
  const lowest = points.reduce<ForecastPoint | null>((min, p) => (min === null || p.balance < min.balance ? p : min), null);
  return {
    points,
    lowest,
    firstNegative: points.find((p) => p.balance < 0) ?? null,
    overdue: round2(unpaid.filter((u) => u.day < today).reduce((sum, u) => sum + u.amount, 0)),
    totalDue: round2(unpaid.reduce((sum, u) => sum + u.amount, 0)),
  };
}
