import { receiptEvents, type ReceiptEvent } from "@/lib/cash-flow";
import { expenseCashOutflowRows, type CashOutflowRow } from "@/lib/installments";
import type { Expense, Order } from "@/server/types";

/** As entradas e saídas de dinheiro de verdade, montadas do mesmo jeito em todas as telas e planilhas de Finanças. */
export function cashFlowSources(d: { orders: Order[]; payments: { orderId: string; amount: number; paidAt: string }[]; expenses: Expense[]; today: string; autoPay: boolean }): {
  receipts: ReceiptEvent[];
  outflows: CashOutflowRow[];
} {
  return { receipts: receiptEvents(d.orders, d.payments), outflows: expenseCashOutflowRows(d.expenses, d.today, d.autoPay) };
}
