import { describe, expect, it } from "vitest";
import { cashPosition } from "./cash";
import { cashStatement, projectCash, realizedCashByMonth, receiptEvents } from "./cash-flow";
import { buildFinanceAlerts } from "./finance-alerts";
import { expenseCashOutflowRows, payableRows } from "./installments";
import { meiYearProgress } from "./mei";
import { cardInvoices, payableCounts, payableMatches, payableStatus, sortPayables } from "./payables";
import { awaitingOnlineRows, chargeMessageText, daysBetween, quotePipeline, receivableRows, sumBalance } from "./receivables";
import { monthlyResults } from "./finance-stats";
import type { Expense, Order } from "@/server/types";

function order(partial: Partial<Order> & Pick<Order, "id" | "createdAt" | "total">): Order {
  return {
    channel: "whatsapp",
    items: [],
    subtotal: partial.total,
    shipping: 0,
    discount: 0,
    paymentMethod: "pix",
    status: "Em preparação",
    paymentStatus: "pending",
    ...partial,
  } as Order;
}

function expense(partial: Partial<Expense> & Pick<Expense, "id" | "description" | "totalValue" | "purchaseDate">): Expense {
  return { category: "material", createdAt: `${partial.purchaseDate}T12:00:00.000Z`, ...partial } as Expense;
}

describe("entradas de caixa (receiptEvents)", () => {
  const orders: Order[] = [
    order({ id: "ONL-1", channel: "online", createdAt: "2026-11-05T15:00:00.000Z", total: 100, paymentStatus: "approved", status: "Pagamento aprovado", paymentFee: 5 }),
    order({ id: "MAN-1", createdAt: "2026-10-20T15:00:00.000Z", total: 480, depositAmount: 240 }),
    order({ id: "MAN-2", createdAt: "2026-11-10T15:00:00.000Z", total: 90, depositAmount: 90, paymentStatus: "approved", status: "Entregue" }),
    order({ id: "CONSIG-1", createdAt: "2026-11-12T15:00:00.000Z", total: 200, status: "Entregue", paymentStatus: "approved" }),
    order({ id: "CANC-1", createdAt: "2026-11-02T15:00:00.000Z", total: 300, status: "Cancelado", depositAmount: 300 }),
  ];
  const payments = [
    { orderId: "MAN-1", amount: 240, paidAt: "2026-10-21T15:00:00.000Z" },
    { orderId: "MAN-2", amount: 40, paidAt: "2026-11-10T16:00:00.000Z" },
  ];

  it("bate exatamente com o Em caixa (recebido e taxas)", () => {
    const events = receiptEvents(orders, payments);
    const position = cashPosition({ openingBalance: 0, openingDate: "2026-10-31", orders, payments, expenses: [], today: "2026-11-28" });
    const after = events.filter((e) => e.day > "2026-10-31");
    expect(Math.round(after.reduce((s, e) => s + e.amount, 0) * 100) / 100).toBe(position.received);
    expect(Math.round(after.reduce((s, e) => s + e.fee, 0) * 100) / 100).toBe(position.fees);
  });

  it("ignora pedido cancelado e conta o sinal no dia em que foi pago", () => {
    const events = receiptEvents(orders, payments);
    expect(events.some((e) => e.orderId === "CANC-1")).toBe(false);
    const sinal = events.find((e) => e.orderId === "MAN-1");
    expect(sinal?.day).toBe("2026-10-21");
    expect(sinal?.amount).toBe(240);
  });

  it("o fluxo mostra o que entrou de verdade, não o total dos pedidos", () => {
    const months = realizedCashByMonth(receiptEvents(orders, payments), [], "2026-11-28", 2);
    const october = months.find((m) => m.key === "2026-10");
    expect(october?.inflow).toBe(240);
    const november = months.find((m) => m.key === "2026-11");
    expect(november?.inflow).toBe(100 + 90 + 200);
    expect(november?.fees).toBe(5);
  });
});

describe("previsão de caixa", () => {
  it("desconta as contas semana a semana e as atrasadas na primeira", () => {
    const forecast = projectCash(100, [{ day: "2026-11-20", amount: 30 }, { day: "2026-12-01", amount: 50 }, { day: "2026-12-08", amount: 40 }], "2026-11-28", 4);
    expect(forecast.points[0]).toMatchObject({ due: 80, balance: 20 });
    expect(forecast.points[1]).toMatchObject({ due: 40, balance: -20 });
    expect(forecast.firstNegative?.index).toBe(1);
    expect(forecast.lowest?.balance).toBe(-20);
    expect(forecast.overdue).toBe(30);
    expect(forecast.totalDue).toBe(120);
  });

  it("sem contas, o saldo fica igual", () => {
    const forecast = projectCash(250, [], "2026-11-28", 3);
    expect(forecast.points.map((p) => p.balance)).toEqual([250, 250, 250]);
    expect(forecast.firstNegative).toBeNull();
  });
});

describe("contas a pagar", () => {
  const expenses: Expense[] = [
    expense({ id: "a", description: "Filamento", totalValue: 60, purchaseDate: "2026-11-04", paymentMethod: "cartao", cardName: "Nubank", installments: 3, firstDueDate: "2026-11-20" }),
    expense({ id: "b", description: "Sacolas", totalValue: 86.16, purchaseDate: "2026-11-18", paymentMethod: "pix" }),
    expense({ id: "c", description: "Maçarico", totalValue: 100, purchaseDate: "2026-11-03", paymentMethod: "cartao", installments: 1, firstDueDate: "2026-12-10" }),
  ];
  const today = "2026-11-28";
  const rows = payableRows(expenses, today, false);

  it("com o pagamento automático desligado, o vencido fica atrasado até ser marcado", () => {
    const first = rows.find((r) => r.expenseId === "a" && r.number === 1)!;
    expect(first.paid).toBe(false);
    expect(first.overdue).toBe(true);
    expect(payableStatus(first, today)).toBe("atrasada");
  });

  it("gasto simples já nasce pago", () => {
    const simple = rows.find((r) => r.expenseId === "b")!;
    expect(simple.paid).toBe(true);
    expect(simple.simple).toBe(true);
  });

  it("filtros e contagens", () => {
    const counts = payableCounts(rows, today);
    expect(counts.atrasadas.count).toBe(1);
    expect(counts.atrasadas.total).toBe(20);
    expect(counts.abertas.count).toBe(4);
    expect(counts.pagas.count).toBe(1);
    expect(payableMatches(rows.find((r) => r.expenseId === "c")!, "7dias", today)).toBe(false);
    expect(payableMatches(rows.find((r) => r.expenseId === "c")!, "abertas", today)).toBe(true);
    const open = rows.filter((r) => payableMatches(r, "abertas", today));
    expect(sortPayables(open, "abertas")[0].expenseId).toBe("a");
  });

  it("agrupa a fatura por cartão e mês, separando as compras sem nome de cartão", () => {
    const invoices = cardInvoices(rows);
    const nubank = invoices.find((i) => i.card === "Nubank" && i.month === "2026-11");
    expect(nubank?.total).toBe(20);
    const unnamed = invoices.find((i) => !i.named);
    expect(unnamed?.total).toBe(100);
  });

  it("saídas de caixa trazem a descrição para o extrato", () => {
    const outflows = expenseCashOutflowRows(expenses, today, false);
    expect(outflows.map((o) => o.description)).toContain("Sacolas");
    const statement = cashStatement([], outflows, "2026-11");
    expect(statement[0].kind).toBe("saida");
    expect(statement[0].amount).toBeLessThan(0);
  });
});

describe("contas a receber", () => {
  const orders: Order[] = [
    order({ id: "FAZ-OLD", createdAt: "2026-11-04T15:00:00.000Z", total: 36.5, status: "Pedido recebido" }),
    order({ id: "FAZ-HALF", createdAt: "2026-11-23T15:00:00.000Z", total: 480, depositAmount: 240 }),
    order({ id: "FAZ-PAID", createdAt: "2026-11-10T15:00:00.000Z", total: 90, paymentStatus: "approved", depositAmount: 90 }),
    order({ id: "ONL-PEND", channel: "online", createdAt: "2026-11-27T15:00:00.000Z", total: 120, status: "Pedido recebido" }),
    order({ id: "FAZ-CANC", createdAt: "2026-11-05T15:00:00.000Z", total: 50, status: "Cancelado" }),
  ];

  it("lista só vendas do painel com saldo, a mais antiga primeiro, marcando as paradas", () => {
    const rows = receivableRows(orders, "2026-11-28", 7);
    expect(rows.map((r) => r.orderId)).toEqual(["FAZ-OLD", "FAZ-HALF"]);
    expect(rows[0]).toMatchObject({ balance: 36.5, ageDays: 24, late: true });
    expect(rows[1]).toMatchObject({ balance: 240, received: 240, late: false });
    expect(sumBalance(rows)).toBe(276.5);
  });

  it("pedido do site aguardando pagamento fica separado", () => {
    const rows = awaitingOnlineRows(orders, "2026-11-28", 7);
    expect(rows.map((r) => r.orderId)).toEqual(["ONL-PEND"]);
  });

  it("orçamentos enviados viram previsão, com vencidos marcados", () => {
    const lines = quotePipeline(
      [
        { id: "1", number: 34, status: "enviado", customerName: "Gabriel", total: 200, validUntil: "2026-11-14T03:00:00.000Z" },
        { id: "2", number: 62, status: "enviado", customerName: "Rodolfo", total: 72, validUntil: "2026-12-05T03:00:00.000Z" },
        { id: "3", number: 70, status: "aprovado", customerName: "Ana", total: 10, validUntil: "2026-12-05T03:00:00.000Z" },
      ],
      "2026-11-28",
    );
    expect(lines.map((l) => l.number)).toEqual([34, 62]);
    expect(lines[0].expired).toBe(true);
    expect(lines[1].daysLeft).toBe(7);
  });

  it("monta a mensagem de cobrança, com ou sem nome", () => {
    const template = "Oi {{nome}}, tudo bem? Saldo de {{saldo}} do pedido {{pedido}}.";
    expect(chargeMessageText(template, { name: "Maria da Silva", orderId: "FAZ-1", balance: 36.5 })).toContain("Oi Maria, tudo bem?");
    expect(chargeMessageText(template, { orderId: "FAZ-1", balance: 36.5 })).toContain("Oi, tudo bem?");
    expect(daysBetween("2026-11-04", "2026-11-28")).toBe(24);
  });
});

describe("limite do MEI", () => {
  const now = new Date("2026-11-28T15:00:00.000Z");
  const sales = (total: number) => [order({ id: "X", createdAt: "2026-06-10T15:00:00.000Z", total, status: "Entregue", paymentStatus: "approved" })];

  it("calcula o percentual e o nível", () => {
    expect(meiYearProgress(sales(40500), 81000, now)).toMatchObject({ pct: 50, level: "ok", remaining: 40500 });
    expect(meiYearProgress(sales(60000), 81000, now)?.level).toBe("atencao");
    expect(meiYearProgress(sales(75000), 81000, now)?.level).toBe("limite");
    expect(meiYearProgress(sales(90000), 81000, now)).toMatchObject({ level: "acima", remaining: 0 });
  });

  it("limite zero desliga o acompanhamento e outro ano não conta", () => {
    expect(meiYearProgress(sales(100), 0, now)).toBeNull();
    const lastYear = [order({ id: "Y", createdAt: "2025-06-10T15:00:00.000Z", total: 5000, status: "Entregue", paymentStatus: "approved" })];
    expect(meiYearProgress(lastYear, 81000, now)?.revenue).toBe(0);
  });
});

describe("resultado mês a mês", () => {
  it("separa venda, custo, despesa e equipamento por mês, do mais recente ao mais antigo", () => {
    const orders = [
      order({ id: "O1", createdAt: "2026-10-10T15:00:00.000Z", total: 1000, status: "Entregue", paymentStatus: "approved" }),
      order({ id: "O2", createdAt: "2026-11-10T15:00:00.000Z", total: 2000, status: "Entregue", paymentStatus: "approved" }),
    ];
    const expenses = [
      expense({ id: "E1", description: "Filamento", totalValue: 300, purchaseDate: "2026-10-12" }),
      expense({ id: "E2", description: "Energia", totalValue: 50, purchaseDate: "2026-11-27", category: "operacional" }),
      expense({ id: "E3", description: "Impressora", totalValue: 2000, purchaseDate: "2026-10-05", category: "equipamento" }),
    ];
    const results = monthlyResults(orders, expenses, new Date("2026-11-28T15:00:00.000Z"));
    expect(results.map((r) => r.key)).toEqual(["2026-11", "2026-10"]);
    expect(results[0]).toMatchObject({ revenue: 2000, cogs: 0, opex: 50, profit: 1950, current: true });
    expect(results[1]).toMatchObject({ revenue: 1000, cogs: 300, equipment: 2000, profit: 700 });
  });
});

describe("alertas de finanças", () => {
  const rows = payableRows(
    [expense({ id: "a", description: "Filamento Azul", totalValue: 18, purchaseDate: "2026-11-04", paymentMethod: "cartao", installments: 1, firstDueDate: "2026-11-18" })],
    "2026-11-28",
    false,
  );

  it("sem nada a avisar a lista vem vazia", () => {
    expect(buildFinanceAlerts({ overdue: [], dueSoon: [], dueSoonDays: 3, lateReceivables: [], forecast: null, mei: null, cashConfigured: true })).toEqual([]);
  });

  it("põe o mais urgente primeiro e inclui o saldo não informado", () => {
    const alerts = buildFinanceAlerts({ overdue: rows.filter((r) => r.overdue), dueSoon: [], dueSoonDays: 3, lateReceivables: [], forecast: null, mei: null, cashConfigured: false });
    expect(alerts.map((a) => a.id)).toEqual(["atrasadas", "saldo"]);
    expect(alerts[0].title).toContain("1 conta atrasada soma");
  });
});
