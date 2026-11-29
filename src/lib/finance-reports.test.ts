import { describe, expect, it } from "vitest";
import { breakEven } from "./break-even";
import { cashTable, expensesTable, inPeriod, parseExportKind, parsePeriod, periodSlug, salesTable, summaryTable } from "./finance-export";
import { monthlyResults } from "./finance-stats";
import { receiptEvents } from "./cash-flow";
import { expenseCashOutflowRows } from "./installments";
import { toCsv } from "./csv";
import { stockValue } from "./stock-value";
import type { Product } from "./types";
import type { Expense, Order } from "@/server/types";

function order(partial: Partial<Order> & Pick<Order, "id" | "createdAt" | "total">): Order {
  return { channel: "whatsapp", items: [], subtotal: partial.total, shipping: 0, discount: 0, paymentMethod: "pix", status: "Entregue", paymentStatus: "approved", ...partial } as Order;
}

function expense(partial: Partial<Expense> & Pick<Expense, "id" | "description" | "totalValue" | "purchaseDate">): Expense {
  return { category: "material", createdAt: `${partial.purchaseDate}T12:00:00.000Z`, ...partial } as Expense;
}

const now = new Date("2026-11-28T15:00:00.000Z");

describe("ponto de equilíbrio", () => {
  const orders = [
    order({ id: "O1", createdAt: "2026-09-10T15:00:00.000Z", total: 1000 }),
    order({ id: "O2", createdAt: "2026-10-10T15:00:00.000Z", total: 1000 }),
    order({ id: "O3", createdAt: "2026-11-10T15:00:00.000Z", total: 500 }),
  ];
  const expenses = [
    expense({ id: "E1", description: "Filamento", totalValue: 400, purchaseDate: "2026-09-12" }),
    expense({ id: "E2", description: "Filamento", totalValue: 400, purchaseDate: "2026-10-12" }),
    expense({ id: "E3", description: "Energia", totalValue: 100, purchaseDate: "2026-09-27", category: "operacional" }),
    expense({ id: "E4", description: "Energia", totalValue: 100, purchaseDate: "2026-10-27", category: "operacional" }),
    expense({ id: "E5", description: "Filamento", totalValue: 200, purchaseDate: "2026-11-05" }),
    expense({ id: "E6", description: "Assinatura", totalValue: 120, purchaseDate: "2026-11-06", category: "operacional" }),
  ];
  const results = monthlyResults(orders, expenses, now);

  it("gastos fixos divididos pela margem dos meses com venda", () => {
    const result = breakEven(results, "2026-11", 50)!;
    expect(result.months).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(result.grossMargin).toBe(0.6);
    // o maior entre a média (106,67) e o último mês (120), mais 50 de parcela de equipamento
    expect(result.fixedMonthly).toBe(170);
    expect(result.breakEvenRevenue).toBe(283.33);
    expect(result.currentRevenue).toBe(500);
    expect(result.coveragePct).toBe(176);
  });

  it("mês só de compras, sem venda, não entra na margem", () => {
    const withSetupMonth = monthlyResults(
      orders,
      [...expenses, expense({ id: "E0", description: "Impressora", totalValue: 3000, purchaseDate: "2026-08-02" })],
      now,
    );
    expect(breakEven(withSetupMonth, "2026-11", 0)?.months).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(breakEven(withSetupMonth, "2026-11", 0)?.grossMargin).toBe(0.6);
  });

  it("sem margem não há equilíbrio e sem vendas não há cálculo", () => {
    const losing = monthlyResults([order({ id: "L", createdAt: "2026-10-10T15:00:00.000Z", total: 100 })], [expense({ id: "X", description: "Filamento", totalValue: 300, purchaseDate: "2026-10-05" })], now);
    expect(breakEven(losing, "2026-11", 0)?.breakEvenRevenue).toBeNull();
    expect(breakEven([], "2026-11", 0)).toBeNull();
  });
});

describe("valor do estoque", () => {
  const product = (partial: Partial<Product> & Pick<Product, "slug" | "name" | "stock">): Product => ({ categorySlug: "c", categoryName: "Casa", type: "pronta_entrega", description: "", materials: [], scaleOptions: [], tags: [], ...partial }) as Product;
  const products = [
    product({ slug: "a", name: "Vaso", stock: 10, price: 20 }),
    product({ slug: "b", name: "Chaveiro", stock: 5, price: 10 }),
    product({ slug: "c", name: "Sob consulta", stock: 2 }),
    product({ slug: "d", name: "Encomenda", stock: 9, price: 50, type: "sob_encomenda" }),
    product({ slug: "e", name: "Sem estoque", stock: 0, price: 99 }),
  ];
  const item = (slug: string) => ({ productSlug: slug, name: slug, categoryName: "", material: "", color: "", quantity: 1, price: 1 });
  const orders = [
    order({ id: "1", createdAt: "2026-11-20T15:00:00.000Z", total: 20, items: [item("a")] }),
    order({ id: "2", createdAt: "2026-08-01T15:00:00.000Z", total: 10, items: [item("b")] }),
    order({ id: "3", createdAt: "2026-11-25T15:00:00.000Z", total: 10, items: [item("c")], status: "Cancelado" }),
  ];

  it("soma só pronta entrega com estoque, a preço de venda", () => {
    const summary = stockValue(products, orders, "2026-11-28", 60);
    expect(summary.products).toBe(3);
    expect(summary.units).toBe(17);
    expect(summary.value).toBe(250);
    expect(summary.noPrice).toBe(1);
    expect(summary.lines[0].slug).toBe("a");
  });

  it("marca como parado o que não vende há tempo ou nunca vendeu (venda cancelada não conta)", () => {
    const summary = stockValue(products, orders, "2026-11-28", 60);
    const idle = Object.fromEntries(summary.lines.map((l) => [l.slug, l.idle]));
    expect(idle).toEqual({ a: false, b: true, c: true });
    expect(summary.idleValue).toBe(50);
    expect(summary.idleUnits).toBe(7);
    expect(summary.lines.find((l) => l.slug === "a")?.daysSinceSale).toBe(8);
    expect(summary.lines.find((l) => l.slug === "c")?.lastSaleDay).toBeNull();
  });
});

describe("exportação para o contador", () => {
  const orders = [
    order({ id: "FAZ-1", createdAt: "2026-10-10T15:00:00.000Z", total: 100, customerName: "Ana", depositAmount: 100 }),
    order({ id: "FAZ-2", createdAt: "2026-11-10T15:00:00.000Z", total: 480, customerName: "Raylla", paymentStatus: "pending", status: "Em preparação", depositAmount: 240 }),
    order({ id: "FAZ-3", createdAt: "2026-11-11T15:00:00.000Z", total: 50, status: "Cancelado" }),
  ];
  const payments = [{ orderId: "FAZ-2", amount: 240, paidAt: "2026-11-12T15:00:00.000Z" }];
  const receipts = receiptEvents(orders, payments);
  const expenses = [
    expense({ id: "E1", description: "Energia Nov", totalValue: 29, purchaseDate: "2026-11-27", category: "operacional", categoryId: "fcat_energia", paymentMethod: "pix" }),
    expense({ id: "E2", description: "Filamento", totalValue: 60, purchaseDate: "2026-10-04", paymentMethod: "cartao", cardName: "Nubank", installments: 3, firstDueDate: "2026-11-05" }),
  ];

  it("lê o período da URL e ignora valor inválido", () => {
    expect(parsePeriod("2026-11", null)).toEqual({ kind: "month", key: "2026-11" });
    expect(parsePeriod(null, "2026")).toEqual({ kind: "year", year: "2026" });
    expect(parsePeriod("2026-13", "abc")).toEqual({ kind: "all" });
    expect(inPeriod("2026-11-05", { kind: "month", key: "2026-11" })).toBe(true);
    expect(inPeriod("2026-10-05", { kind: "year", year: "2026" })).toBe(true);
    expect(periodSlug({ kind: "all" })).toBe("tudo");
    expect(parseExportKind("vendas")).toBe("vendas");
    expect(parseExportKind("senhas")).toBeNull();
  });

  it("vendas: confirmadas, com recebido e saldo", () => {
    const table = salesTable(orders, receipts, { kind: "month", key: "2026-11" });
    expect(table.rows).toHaveLength(1);
    const row = table.rows[0];
    expect(row[0]).toBe("10/11/2026");
    expect(row.slice(5, 8)).toEqual([480, 240, 240]);
    expect(salesTable(orders, receipts, { kind: "all" }).rows).toHaveLength(2);
  });

  it("despesas: com categoria detalhada, grupo e cartão", () => {
    const table = expensesTable(expenses, { fcat_energia: "Energia" }, { kind: "all" });
    expect(table.rows.map((r) => r[1])).toEqual(["Filamento", "Energia Nov"]);
    const energy = table.rows[1];
    expect(energy[2]).toBe("Energia");
    expect(energy[3]).toBe("Despesa operacional");
    expect(table.rows[0][5]).toBe("Nubank");
    expect(table.rows[0][6]).toBe(3);
  });

  it("caixa: entradas e saídas em ordem cronológica, saída negativa", () => {
    const outflows = expenseCashOutflowRows(expenses, "2026-11-28", false);
    const table = cashTable(receipts, outflows, {}, { kind: "month", key: "2026-11" });
    expect(String(table.rows[0][0]) <= String(table.rows[table.rows.length - 1][0])).toBe(true);
    expect(table.rows.some((r) => r[1] === "Saída" && Number(r[4]) < 0)).toBe(true);
    expect(table.rows.some((r) => r[1] === "Entrada" && r[4] === 240)).toBe(true);
  });

  it("resumo: receita acumulada no ano", () => {
    const table = summaryTable(orders, expenses, receipts, { kind: "year", year: "2026" }, new Date("2026-11-28T15:00:00.000Z"));
    expect(table.rows.map((r) => r[0])).toEqual(["10/2026", "11/2026"]);
    expect(table.rows[0][1]).toBe(100);
    expect(table.rows[1][8]).toBe(580);
  });

  it("vira CSV com vírgula decimal e ponto e vírgula", () => {
    const csv = toCsv(["Valor"], [[1234.5], ["= perigoso"]]);
    expect(csv).toContain("1234,5");
    expect(csv).toContain("'= perigoso");
  });
});
