import { isConfirmed } from "@/lib/finance-stats";
import { round2 } from "@/lib/money";
import { daysBetween } from "@/lib/receivables";
import { storeDayKey } from "@/lib/store-time";
import type { Product } from "@/lib/types";
import type { Order } from "@/server/types";

export type StockLine = {
  slug: string;
  name: string;
  categoryName: string;
  stock: number;
  /** Preço de venda; `null` = sob consulta (sem valor para somar). */
  price: number | null;
  /** Unidades em estoque vezes o preço de venda. */
  value: number;
  /** Último dia (AAAA-MM-DD) em que o produto saiu em uma venda confirmada. */
  lastSaleDay: string | null;
  daysSinceSale: number | null;
  /** Parado: nunca vendeu ou está há `idleDays` dias ou mais sem vender. */
  idle: boolean;
  hidden: boolean;
};

export type StockSummary = {
  units: number;
  /** Valor a preço de venda (o custo de cada peça ainda não está cadastrado na ficha técnica). */
  value: number;
  products: number;
  idleUnits: number;
  idleValue: number;
  idleProducts: number;
  noPrice: number;
  lines: StockLine[];
};

/**
 * O dinheiro que está parado em estoque de pronta entrega, a preço de venda, e quanto dele não vende há tempo. Só conta produto com
 * estoque; peça sob encomenda não tem estoque. A "última venda" vem dos itens dos pedidos confirmados.
 */
export function stockValue(products: Product[], orders: Order[], today: string, idleDays = 60): StockSummary {
  const lastSale = new Map<string, string>();
  for (const order of orders) {
    if (!isConfirmed(order)) continue;
    const day = storeDayKey(new Date(order.createdAt));
    for (const item of order.items) {
      const known = lastSale.get(item.productSlug);
      if (!known || day > known) lastSale.set(item.productSlug, day);
    }
  }
  const lines: StockLine[] = products
    .filter((p) => p.type === "pronta_entrega" && p.stock > 0)
    .map((p) => {
      const lastSaleDay = lastSale.get(p.slug) ?? null;
      const daysSinceSale = lastSaleDay ? Math.max(0, daysBetween(lastSaleDay, today)) : null;
      const price = typeof p.price === "number" ? p.price : null;
      return {
        slug: p.slug,
        name: p.name,
        categoryName: p.categoryName,
        stock: p.stock,
        price,
        value: price === null ? 0 : round2(price * p.stock),
        lastSaleDay,
        daysSinceSale,
        idle: daysSinceSale === null || daysSinceSale >= idleDays,
        hidden: Boolean(p.hidden),
      };
    })
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const idle = lines.filter((l) => l.idle);
  return {
    units: lines.reduce((sum, l) => sum + l.stock, 0),
    value: round2(lines.reduce((sum, l) => sum + l.value, 0)),
    products: lines.length,
    idleUnits: idle.reduce((sum, l) => sum + l.stock, 0),
    idleValue: round2(idle.reduce((sum, l) => sum + l.value, 0)),
    idleProducts: idle.length,
    noPrice: lines.filter((l) => l.price === null).length,
    lines,
  };
}
