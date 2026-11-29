import { orderBalanceDue } from "@/lib/admin-stats";
import { CONSIGNMENT_ID_PREFIX } from "@/lib/finance-stats";
import { firstName, formatPrice } from "@/lib/format";
import { round2 } from "@/lib/money";
import { receivedAmount } from "@/lib/payment";
import { storeDayKey } from "@/lib/store-time";
import type { Quote } from "@/lib/quote";
import type { Order } from "@/server/types";

/** Dias de calendário entre dois dias AAAA-MM-DD (0 = mesmo dia). */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000);
}

export type ReceivableRow = {
  orderId: string;
  customerName?: string;
  customerPhone?: string;
  channel: Order["channel"];
  total: number;
  received: number;
  balance: number;
  /** Dia em que o pedido foi lançado (AAAA-MM-DD). */
  day: string;
  ageDays: number;
  /** Dia combinado com o cliente para pagar o saldo (AAAA-MM-DD), se houver. */
  dueDay?: string;
  /** Parado: passou do dia combinado ou, sem dia combinado, está em aberto há tempo demais (prazo nas Regras da loja). */
  late: boolean;
};

function toRow(order: Order, today: string, lateDays: number): ReceivableRow {
  const day = storeDayKey(new Date(order.createdAt));
  const ageDays = Math.max(0, daysBetween(day, today));
  return {
    orderId: order.id,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    channel: order.channel,
    total: order.total,
    received: receivedAmount(order),
    balance: orderBalanceDue(order),
    day,
    ageDays,
    dueDay: order.paymentDueDate?.slice(0, 10),
    late: order.paymentDueDate ? order.paymentDueDate.slice(0, 10) < today : ageDays >= lateDays,
  };
}

/**
 * Vendas lançadas no painel (presencial, WhatsApp...) com saldo em aberto, a mais antiga primeiro. Pedido do site não entra aqui: ele
 * só existe depois do pagamento ou fica aguardando (veja awaitingOnlineRows).
 */
export function receivableRows(orders: Order[], today: string, lateDays: number): ReceivableRow[] {
  return orders
    .filter((o) => !o.id.startsWith(CONSIGNMENT_ID_PREFIX) && o.channel !== "online" && orderBalanceDue(o) > 0)
    .map((o) => toRow(o, today, lateDays))
    .sort((a, b) => a.day.localeCompare(b.day) || a.orderId.localeCompare(b.orderId));
}

/** Pedidos do site ainda sem pagamento aprovado (Pix ou boleto gerado e não pago): podem virar dinheiro ou expirar. */
export function awaitingOnlineRows(orders: Order[], today: string, lateDays: number): ReceivableRow[] {
  return orders
    .filter((o) => o.channel === "online" && !o.id.startsWith(CONSIGNMENT_ID_PREFIX) && orderBalanceDue(o) > 0)
    .map((o) => toRow(o, today, lateDays))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function sumBalance(rows: { balance: number }[]): number {
  return round2(rows.reduce((sum, r) => sum + r.balance, 0));
}

export type QuoteLine = {
  id: string;
  number: number;
  customerName: string;
  customerPhone?: string;
  total: number;
  validUntil: string;
  expired: boolean;
  /** Dias até vencer (negativo = já venceu). */
  daysLeft: number;
};

/** Orçamentos enviados e ainda sem resposta: dinheiro possível, não contado no caixa até virar pedido. */
export function quotePipeline(quotes: Pick<Quote, "id" | "number" | "status" | "customerName" | "customerPhone" | "total" | "validUntil">[], today: string): QuoteLine[] {
  return quotes
    .filter((q) => q.status === "enviado")
    .map((q) => {
      const validUntil = q.validUntil.slice(0, 10);
      const daysLeft = daysBetween(today, validUntil);
      return { id: q.id, number: q.number, customerName: q.customerName, customerPhone: q.customerPhone, total: q.total, validUntil, expired: daysLeft < 0, daysLeft };
    })
    .sort((a, b) => a.validUntil.localeCompare(b.validUntil));
}

/** Texto de cobrança já escrito na caixa do Conversas, a partir do modelo das Regras da loja. */
export function chargeMessageText(template: string, input: { name?: string; orderId: string; balance: number }): string {
  const values: Record<string, string> = {
    nome: input.name?.trim() ? firstName(input.name) : "",
    pedido: input.orderId,
    saldo: formatPrice(input.balance),
  };
  // Sem nome, "Oi {{nome}}, tudo bem?" vira "Oi, tudo bem?" (sem espaço sobrando antes da vírgula).
  return template
    .replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (whole, key: string) => values[key] ?? whole)
    .replace(/[ \t]+,/g, ",")
    .replace(/[ \t]{2,}/g, " ");
}
