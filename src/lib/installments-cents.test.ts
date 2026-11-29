import { describe, expect, it } from "vitest";
import { expenseInstallments } from "./installments";

describe("parcelas em centavos", () => {
  const base = { purchaseDate: "2026-11-01", installments: 3, paymentMethod: "cartao" } as const;

  it("divide 0,21 em 3 parcelas iguais de 0,07 (ponto flutuante tirava 1 centavo de cada)", () => {
    const rows = expenseInstallments({ ...base, totalValue: 0.21 });
    expect(rows.map((r) => r.amount)).toEqual([0.07, 0.07, 0.07]);
  });

  it("os centavos que sobram ficam na última parcela e a soma sempre bate com o total", () => {
    const rows = expenseInstallments({ ...base, totalValue: 100 });
    expect(rows.map((r) => r.amount)).toEqual([33.33, 33.33, 33.34]);
    for (const total of [0.01, 0.07, 1.1, 19.99, 107.94, 2049, 353.8]) {
      for (const parts of [2, 3, 6, 10, 12]) {
        const sum = expenseInstallments({ ...base, totalValue: total, installments: parts }).reduce((s, r) => s + r.amount, 0);
        expect(Math.round(sum * 100)).toBe(Math.round(total * 100));
      }
    }
  });
});
