import { describe, expect, it } from "vitest";
import { computeQuoteTotals, quoteItemsFromOrder } from "./quote";

describe("quoteItemsFromOrder", () => {
  const previous = [
    { description: "Chaveiro com nome", details: "PLA preto, 5 cm", quantity: 10, unitPrice: 6, imageUrl: "x.webp" },
    { description: "Suporte de celular", quantity: 1, unitPrice: 30, productSlug: "suporte-celular" },
  ];

  it("mantém detalhes e foto do item que só mudou quantidade e preço", () => {
    const items = quoteItemsFromOrder(
      [
        { productSlug: "avulso-chaveiro-com-nome", name: "Chaveiro com nome", material: "PLA preto, 5 cm", quantity: 20, price: 5.5 },
        { productSlug: "suporte-celular", name: "Suporte de celular", quantity: 1, price: 30 },
      ],
      previous as never,
    );
    expect(items[0]).toMatchObject({ description: "Chaveiro com nome", details: "PLA preto, 5 cm", quantity: 20, unitPrice: 5.5, imageUrl: "x.webp" });
    expect(items[1]).toMatchObject({ productSlug: "suporte-celular", quantity: 1, unitPrice: 30 });
  });

  it("item novo do upgrade entra com material e cor como detalhes", () => {
    const items = quoteItemsFromOrder(
      [
        { productSlug: "avulso-chaveiro-com-nome", name: "Chaveiro com nome", material: "PLA preto, 5 cm", quantity: 10, price: 6 },
        { productSlug: "avulso-caixa", name: "Caixa presente", material: "PETG", color: "Rosa", quantity: 2, price: 12 },
      ],
      previous as never,
    );
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ description: "Caixa presente", details: "PETG · Rosa", quantity: 2, unitPrice: 12 });
    expect(items[1].productSlug).toBeUndefined();
    expect(computeQuoteTotals(items, 0, 10).total).toBe(94);
  });
});

describe("quoteItemsFromOrder com nome trocado no pedido", () => {
  it("acha o item pelo código avulso que nasceu da descrição do orçamento", () => {
    const items = quoteItemsFromOrder(
      [{ productSlug: "avulso-trofeu-volei", name: "Troféu Terceiro Colocado", material: "PLA Dourado", quantity: 5, price: 90 }],
      [{ description: "Troféu Vôlei", details: "PLA Dourado", quantity: 3, unitPrice: 70, imageUrl: "t.webp" }] as never,
    );
    expect(items[0]).toMatchObject({ description: "Troféu Terceiro Colocado", details: "PLA Dourado", quantity: 5, unitPrice: 90, imageUrl: "t.webp" });
  });
});
