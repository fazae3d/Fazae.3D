import { round2 } from "@/lib/money";
import type { MonthlyResult } from "@/lib/finance-stats";

export type BreakEven = {
  /** Meses (AAAA-MM) usados no cálculo. */
  months: string[];
  /** Quanto a loja precisa cobrir todo mês: despesas operacionais e as parcelas de equipamento do mês. */
  fixedMonthly: number;
  /** Sobra de cada R$ 1 vendido depois do custo dos produtos e das taxas (0 a 1). */
  grossMargin: number;
  /** Faturamento do mês em que a loja empata (lucro zero). `null` quando a margem não permite calcular. */
  breakEvenRevenue: number | null;
  /** Faturamento do mês atual até agora. */
  currentRevenue: number;
  /** Quanto do ponto de equilíbrio o mês atual já cobriu (%). */
  coveragePct: number | null;
};

/**
 * Ponto de equilíbrio do mês: quanto a loja precisa faturar para cobrir o que gasta todo mês, qualquer que seja a venda.
 * Usa os últimos meses COM venda (até 3, o atual incluído): mês só de compras, sem venda, distorceria a margem.
 * - Margem = o que sobra de cada venda depois do custo dos produtos e das taxas, nesses meses.
 * - Gastos fixos = o maior entre a média das despesas operacionais desses meses e a do último mês (assim uma assinatura nova não é
 *   subestimada), mais as parcelas de equipamento que vencem neste mês.
 * Equilíbrio = gastos fixos ÷ margem. Com margem zero ou negativa não há equilíbrio possível (valor `null`).
 * `results` vem do mais recente para o mais antigo (monthlyResults).
 */
export function breakEven(results: MonthlyResult[], currentKey: string, equipmentInstallmentsThisMonth = 0): BreakEven | null {
  const window = results.filter((r) => r.revenue > 0).slice(0, 3);
  if (window.length === 0) return null;

  const revenue = window.reduce((sum, r) => sum + r.revenue, 0);
  const grossMargin = round2((revenue - window.reduce((sum, r) => sum + r.cogs + r.fees, 0)) / revenue);
  const averageOpex = window.reduce((sum, r) => sum + r.opex, 0) / window.length;
  const fixedMonthly = round2(Math.max(averageOpex, window[0].opex) + equipmentInstallmentsThisMonth);
  const breakEvenRevenue = grossMargin > 0 ? round2(fixedMonthly / grossMargin) : null;
  const currentRevenue = results.find((r) => r.key === currentKey)?.revenue ?? 0;
  return {
    months: window.map((r) => r.key).sort(),
    fixedMonthly,
    grossMargin,
    breakEvenRevenue,
    currentRevenue,
    coveragePct: breakEvenRevenue && breakEvenRevenue > 0 ? Math.round((currentRevenue / breakEvenRevenue) * 100) : null,
  };
}
