import { isAdminRequest } from "@/lib/admin-guard";
import { cashFlowSources } from "@/lib/cash-flow-sources";
import { csvResponse, toCsv } from "@/lib/csv";
import { cashTable, expensesTable, parseExportKind, parsePeriod, periodSlug, salesTable, summaryTable } from "@/lib/finance-export";
import { loadFinanceData } from "@/server/finance-data";

/**
 * Planilha (CSV para Excel) das finanças para o contador: ?tipo=resumo|vendas|despesas|caixa e, opcionalmente, ?mes=AAAA-MM ou
 * ?ano=AAAA (sem período, tudo). Só para administrador.
 */
export async function GET(request: Request) {
  if (!(await isAdminRequest())) return new Response("Acesso restrito ao administrador.", { status: 403 });

  const url = new URL(request.url);
  const kind = parseExportKind(url.searchParams.get("tipo"));
  if (!kind) return new Response("Escolha o tipo da planilha: resumo, vendas, despesas ou caixa.", { status: 400 });
  const period = parsePeriod(url.searchParams.get("mes"), url.searchParams.get("ano"));

  const d = await loadFinanceData();
  const { receipts, outflows } = cashFlowSources(d);
  const table =
    kind === "resumo"
      ? summaryTable(d.orders, d.expenses, receipts, period)
      : kind === "vendas"
        ? salesTable(d.orders, receipts, period)
        : kind === "despesas"
          ? expensesTable(d.expenses, d.categoryNames, period)
          : cashTable(receipts, outflows, d.categoryNames, period);
  return csvResponse(`fazae-${kind}-${periodSlug(period)}.csv`, toCsv(table.headers, table.rows));
}
