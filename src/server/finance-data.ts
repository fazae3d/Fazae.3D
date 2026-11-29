import { cashPosition, type CashPosition } from "@/lib/cash";
import { withReadFallback } from "@/lib/db-fallback";
import { consignmentVisitsAsOrders } from "@/lib/finance-stats";
import { committedWithin } from "@/lib/installments";
import { DEFAULT_RULES } from "@/lib/store-rules";
import { storeDayKey } from "@/lib/store-time";
import { fallbackExpenses, fallbackOrders, fallbackProducts } from "@/server/demo-fallback";
import { getAllConsignmentVisits } from "@/server/repositories/consignment-repository";
import { categoryNameMap } from "@/lib/finance-categories";
import { getAllExpenses } from "@/server/repositories/expense-repository";
import { getAllFinanceCards, type FinanceCard } from "@/server/repositories/finance-card-repository";
import { getAllFinanceCategories, type FinanceCategory } from "@/server/repositories/finance-category-repository";
import { getAllOrderPayments, getAllOrders } from "@/server/repositories/order-repository";
import { generateDueRecurringExpenses, getAllRecurringExpenses } from "@/server/repositories/recurring-expense-repository";
import { getAllProducts } from "@/server/repositories/product-repository";
import { getSettings } from "@/server/repositories/settings-repository";
import type { Product } from "@/lib/types";
import type { Expense, Order } from "@/server/types";

export type FinanceData = {
  today: string;
  /** Vendas do site e do painel mais os acertos de consignação (que também são receita). */
  orders: Order[];
  expenses: Expense[];
  payments: Awaited<ReturnType<typeof getAllOrderPayments>>;
  recurring: Awaited<ReturnType<typeof getAllRecurringExpenses>>;
  settings: Awaited<ReturnType<typeof getSettings>> | null;
  finance: typeof DEFAULT_RULES.finance;
  autoPay: boolean;
  cash: CashPosition;
  categories: FinanceCategory[];
  categoryNames: Record<string, string>;
  cards: FinanceCard[];
  /** Só vem preenchido quando a tela pede (`products: true`): o estoque. */
  products: Product[];
  /** Parcelas e faturas que vencem nos próximos 30 dias e ainda não foram pagas. */
  committed30: number;
};

/**
 * Tudo que as telas de Finanças precisam, carregado de uma vez e do mesmo jeito em todas (assim os números não mudam de uma aba
 * para outra). Despesas recorrentes que já venceram são lançadas aqui, sem depender do horário do agendador.
 */
export async function loadFinanceData(options: { products?: boolean } = {}): Promise<FinanceData> {
  const today = storeDayKey(new Date());
  await withReadFallback(() => generateDueRecurringExpenses(today), 0);
  const [salesOrders, expenses, visits, payments, settings, recurring, categories, cards, products] = await Promise.all([
    withReadFallback(() => getAllOrders(), fallbackOrders),
    withReadFallback(() => getAllExpenses(), fallbackExpenses),
    withReadFallback(() => getAllConsignmentVisits(), []),
    withReadFallback(() => getAllOrderPayments(), []),
    withReadFallback(() => getSettings(), null),
    withReadFallback(() => getAllRecurringExpenses(), []),
    withReadFallback(() => getAllFinanceCategories(), []),
    withReadFallback(() => getAllFinanceCards(), []),
    options.products ? withReadFallback(() => getAllProducts(), fallbackProducts) : Promise.resolve([] as Product[]),
  ]);
  const orders = [...salesOrders, ...consignmentVisitsAsOrders(visits)];
  const finance = settings?.rules.finance ?? DEFAULT_RULES.finance;
  const autoPay = finance.autoPayInstallments;
  const cash = cashPosition({
    openingBalance: settings?.cashBalance ?? 0,
    openingDate: settings?.cashBalanceDate ?? null,
    openingAt: settings?.cashBalanceAt ?? null,
    orders,
    payments,
    expenses,
    today,
    autoPayInstallments: autoPay,
  });
  return { today, orders, expenses, payments, recurring, settings, finance, autoPay, cash, categories, categoryNames: categoryNameMap(categories), cards, products, committed30: committedWithin(expenses, today, 30, autoPay) };
}
