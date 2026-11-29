import { round2 } from "@/lib/money";
import { isConfirmed } from "@/lib/finance-stats";
import { toStoreTime } from "@/lib/store-time";
import type { Order } from "@/server/types";

export type MeiLevel = "ok" | "atencao" | "limite" | "acima";

export type MeiProgress = {
  year: number;
  limit: number;
  revenue: number;
  pct: number;
  remaining: number;
  /** Faturamento do ano inteiro se o ritmo de agora continuar (só com pelo menos 1 mês de dados). */
  projected: number | null;
  level: MeiLevel;
};

/**
 * Acompanha o faturamento do ano contra o limite do MEI (Regras da loja). Conta as vendas confirmadas pelo dia do pedido, no fuso da
 * loja, incluindo os acertos de consignação. `limit` 0 desliga o acompanhamento (devolve null).
 */
export function meiYearProgress(orders: Order[], limit: number, now = new Date()): MeiProgress | null {
  if (!(limit > 0)) return null;
  const local = toStoreTime(now);
  const year = local.getUTCFullYear();
  const revenue = round2(
    orders
      .filter((o) => isConfirmed(o) && toStoreTime(new Date(o.createdAt)).getUTCFullYear() === year)
      .reduce((sum, o) => sum + o.total, 0),
  );
  const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
  const dayOfYear = Math.floor((Date.UTC(year, local.getUTCMonth(), local.getUTCDate()) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  const projected = dayOfYear >= 30 && revenue > 0 ? round2((revenue / dayOfYear) * daysInYear) : null;
  const pct = Math.round((revenue / limit) * 100);
  const level: MeiLevel = pct >= 100 ? "acima" : pct >= 90 ? "limite" : pct >= 70 ? "atencao" : "ok";
  return { year, limit, revenue, pct, remaining: round2(Math.max(0, limit - revenue)), projected, level };
}
