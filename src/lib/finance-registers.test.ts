import { describe, expect, it } from "vitest";
import { cardFirstDue } from "./card-billing";
import { cashStatement, projectCash } from "./cash-flow";
import { categoryBreakdown, categoryNameMap, expenseCategoryLabel } from "./finance-categories";
import { buildFinanceAlerts } from "./finance-alerts";
import { suggestRecurring, recurringKey } from "./recurring-suggestions";
import { receivableRows } from "./receivables";
import { expenseCashOutflowRows } from "./installments";
import type { Expense, Order } from "@/server/types";

function expense(partial: Partial<Expense> & Pick<Expense, "id" | "description" | "totalValue" | "purchaseDate">): Expense {
  return { category: "operacional", createdAt: `${partial.purchaseDate}T12:00:00.000Z`, ...partial } as Expense;
}

describe("vencimento da fatura pelo cartão", () => {
  it("fecha dia 25 e vence dia 5: compra até o fechamento vence no mês seguinte, depois dele no outro", () => {
    const card = { closingDay: 25, dueDay: 5 };
    expect(cardFirstDue("2026-11-20", card)).toBe("2026-12-05");
    expect(cardFirstDue("2026-11-25", card)).toBe("2026-12-05");
    expect(cardFirstDue("2026-11-28", card)).toBe("2027-01-05");
  });

  it("fecha dia 5 e vence dia 15: vence no mesmo mês em que fecha", () => {
    const card = { closingDay: 5, dueDay: 15 };
    expect(cardFirstDue("2026-11-03", card)).toBe("2026-11-15");
    expect(cardFirstDue("2026-11-06", card)).toBe("2026-12-15");
  });

  it("dia que não existe no mês vira o último dia dele", () => {
    expect(cardFirstDue("2026-01-10", { closingDay: 31, dueDay: 30 })).toBe("2026-02-28");
    expect(cardFirstDue("2026-01-20", { closingDay: 10, dueDay: 31 })).toBe("2026-02-28");
  });

  it("sem fechamento usa o próximo vencimento; sem vencimento usa o padrão antigo (mesmo dia do mês seguinte)", () => {
    expect(cardFirstDue("2026-11-10", { dueDay: 20 })).toBe("2026-11-20");
    expect(cardFirstDue("2026-11-25", { dueDay: 20 })).toBe("2026-12-20");
    expect(cardFirstDue("2026-11-10", { closingDay: 5 })).toBe("2026-12-10");
    expect(cardFirstDue("2026-11-10", undefined)).toBe("2026-12-10");
  });
});

describe("categorias de gasto", () => {
  const names = categoryNameMap([
    { id: "fcat_energia", name: "Energia" },
    { id: "fcat_assinaturas", name: "Assinaturas e software" },
  ]);

  it("usa o nome da categoria detalhada e, sem ela, o nome do grupo", () => {
    expect(expenseCategoryLabel({ category: "operacional", categoryId: "fcat_energia" }, names)).toBe("Energia");
    expect(expenseCategoryLabel({ category: "material" }, names)).toBe("Material/Insumo");
    expect(expenseCategoryLabel({ category: "operacional", categoryId: "apagada" }, names)).toBe("Operacional");
  });

  it("soma por categoria detalhada, do maior para o menor", () => {
    const rows = categoryBreakdown(
      [
        { category: "operacional", categoryId: "fcat_energia", totalValue: 29 },
        { category: "operacional", categoryId: "fcat_assinaturas", totalValue: 162.9 },
        { category: "operacional", categoryId: "fcat_energia", totalValue: 6.42 },
        { category: "material", totalValue: 100 },
      ],
      names,
    );
    expect(rows.map((r) => [r.label, r.total])).toEqual([
      ["Assinaturas e software", 162.9],
      ["Material/Insumo", 100],
      ["Energia", 35.42],
    ]);
  });
});

describe("sugestão de despesas recorrentes", () => {
  it("reduz a descrição ao que a identifica", () => {
    expect(recurringKey("Energia Setembro - 11Kwh")).toBe("energia");
    expect(recurringKey("Energia Nov")).toBe("energia");
    expect(recurringKey("Pagamento mensal Vercel + Plataforma Uazapi")).toBe("pagamento vercel + plataforma uazapi");
  });

  it("sugere o que aparece em 2 meses ou mais e ainda não é recorrente", () => {
    const expenses = [
      expense({ id: "1", description: "Energia Setembro - 11Kwh", totalValue: 6.42, purchaseDate: "2026-09-30", categoryId: "fcat_energia" }),
      expense({ id: "2", description: "Energia Nov", totalValue: 29, purchaseDate: "2026-11-27", categoryId: "fcat_energia" }),
      expense({ id: "3", description: "Recarga Chip", totalValue: 20, purchaseDate: "2026-10-14" }),
      expense({ id: "4", description: "Impressora", totalValue: 2000, purchaseDate: "2026-09-10", category: "equipamento" }),
      expense({ id: "5", description: "Impressora", totalValue: 2000, purchaseDate: "2026-10-10", category: "equipamento" }),
    ];
    const found = suggestRecurring(expenses, []);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ description: "Energia", amount: 29, dayOfMonth: 27, categoryId: "fcat_energia" });
    expect(found[0].months).toEqual(["2026-09", "2026-11"]);
    expect(suggestRecurring(expenses, [{ description: "Energia" }])).toHaveLength(0);
  });
});

describe("data combinada de recebimento", () => {
  const base = { channel: "whatsapp", items: [], subtotal: 100, shipping: 0, discount: 0, total: 100, paymentMethod: "pix", status: "Em preparação", paymentStatus: "pending" } as const;
  const orders = [
    { ...base, id: "A", createdAt: "2026-11-01T15:00:00.000Z", paymentDueDate: "2026-12-05" },
    { ...base, id: "B", createdAt: "2026-11-01T15:00:00.000Z", paymentDueDate: "2026-11-20" },
    { ...base, id: "C", createdAt: "2026-11-27T15:00:00.000Z" },
    { ...base, id: "D", createdAt: "2026-11-01T15:00:00.000Z" },
  ] as unknown as Order[];

  it("com data combinada, só fica parado depois dela; sem data, vale o tempo em aberto", () => {
    const rows = receivableRows(orders, "2026-11-28", 7);
    const late = Object.fromEntries(rows.map((r) => [r.orderId, r.late]));
    expect(late).toEqual({ A: false, B: true, C: false, D: true });
    expect(rows.find((r) => r.orderId === "A")?.dueDay).toBe("2026-12-05");
  });

  it("o alerta cita a data combinada do pedido mais atrasado", () => {
    const rows = receivableRows(orders, "2026-11-28", 7).filter((r) => r.late);
    const alerts = buildFinanceAlerts({ overdue: [], dueSoon: [], dueSoonDays: 3, lateReceivables: rows, forecast: null, mei: null, cashConfigured: true });
    expect(alerts[0].id).toBe("receber-parado");
  });

  it("a previsão soma o recebimento na semana combinada", () => {
    const base = projectCash(100, [{ day: "2026-12-01", amount: 150 }], "2026-11-28", 3);
    expect(base.firstNegative?.index).toBe(0);
    const withAgreed = projectCash(100, [{ day: "2026-12-01", amount: 150 }], "2026-11-28", 3, [{ day: "2026-12-02", amount: 100 }]);
    expect(withAgreed.points[0]).toMatchObject({ due: 150, expected: 100, balance: 50 });
    expect(withAgreed.firstNegative).toBeNull();
  });
});

describe("extrato com categoria detalhada", () => {
  it("mostra o nome da categoria da saída", () => {
    const expenses = [expense({ id: "e", description: "Vercel", totalValue: 162.9, purchaseDate: "2026-11-27", paymentMethod: "pix", categoryId: "fcat_assinaturas" })];
    const outflows = expenseCashOutflowRows(expenses, "2026-11-28", false);
    const statement = cashStatement([], outflows, "2026-11", { fcat_assinaturas: "Assinaturas e software" });
    expect(statement[0].detail).toContain("Assinaturas e software");
  });
});
