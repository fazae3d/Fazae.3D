import { requireAdminPage } from "@/lib/admin-page-guard";
import { Note, ProgressBar, Section, monthLabel } from "@/components/admin/finance-ui";
import { Badge } from "@/components/admin/finance-ui";
import { MonthFilter } from "@/components/admin/month-filter";
import { breakEven } from "@/lib/break-even";
import { EXPORT_KINDS } from "@/lib/finance-export";
import { payableRows } from "@/lib/installments";
import { stockValue } from "@/lib/stock-value";
import { CHANNEL_LABELS } from "@/lib/channels";
import { categoryBreakdown, expenseCategoryLabel } from "@/lib/finance-categories";
import { channelResults, growthGoal, investmentPayback, monthlyResults, simplifiedDRE } from "@/lib/finance-stats";
import { formatPrice } from "@/lib/format";
import { meiYearProgress } from "@/lib/mei";
import { round2 } from "@/lib/money";
import { storeMonthKey } from "@/lib/store-time";
import { loadFinanceData } from "@/server/finance-data";

function previousMonthKey(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

const num = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

const pct = (value: number, base: number) => (base > 0 ? `${Math.round((value / base) * 100)}%` : "sem receita");

function change(current: number, previous: number) {
  if (previous === 0) return current === 0 ? "igual" : "novo";
  const value = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return `${value >= 0 ? "+" : ""}${value}%`;
}

type DreLine = { label: string; hint?: string; value: number; previous?: number; sign?: "minus"; strong?: boolean; tone?: boolean; share: boolean };

export default async function ResultPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireAdminPage();
  const { mes } = await searchParams;
  const selectedMonth = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : "";
  const d = await loadFinanceData({ products: true });

  // Pedidos têm horário (vale o dia no fuso da loja); gastos são datas sem horário (vale o calendário).
  const orderMonth = (o: { createdAt: string }) => storeMonthKey(new Date(o.createdAt));
  const expenseMonth = (e: { purchaseDate: string }) => new Date(e.purchaseDate).toISOString().slice(0, 7);
  const monthKeys = Array.from(new Set([...d.orders.map(orderMonth), ...d.expenses.map(expenseMonth), d.today.slice(0, 7)])).sort((a, b) => b.localeCompare(a));
  const options = [{ value: "", label: "Todos os meses" }, ...monthKeys.map((key) => ({ value: key, label: monthLabel(key) }))];

  const orders = selectedMonth ? d.orders.filter((o) => orderMonth(o) === selectedMonth) : d.orders;
  const expenses = selectedMonth ? d.expenses.filter((e) => expenseMonth(e) === selectedMonth) : d.expenses;
  const dre = simplifiedDRE(orders, expenses);
  const prevKey = selectedMonth ? previousMonthKey(selectedMonth) : "";
  const prevDre = selectedMonth ? simplifiedDRE(d.orders.filter((o) => orderMonth(o) === prevKey), d.expenses.filter((e) => expenseMonth(e) === prevKey)) : null;
  const hasPrev = prevDre !== null && monthKeys.includes(prevKey);

  const equipment = round2(expenses.filter((e) => e.category === "equipamento").reduce((sum, e) => sum + e.totalValue, 0));
  const totalSpent = round2(expenses.reduce((sum, e) => sum + e.totalValue, 0));
  const grossProfit = round2(dre.grossRevenue - dre.paymentFees - dre.cogs);
  const prevGross = prevDre ? round2(prevDre.grossRevenue - prevDre.paymentFees - prevDre.cogs) : 0;
  const operating = expenses.filter((e) => e.category === "operacional");

  const lines: DreLine[] = [
    { label: "Receita bruta", hint: [dre.shippingIncluded > 0 ? `inclui ${formatPrice(dre.shippingIncluded)} de frete` : null, dre.consignmentIncluded > 0 ? `${formatPrice(dre.consignmentIncluded)} de consignação` : null].filter(Boolean).join(" · ") || undefined, value: dre.grossRevenue, previous: prevDre?.grossRevenue, share: true },
    { label: "Taxas de pagamento", hint: dre.ordersWithFee > 0 ? `em ${dre.ordersWithFee} pedido(s); pedidos antigos não têm a taxa registrada` : "aparece a partir dos próximos pedidos aprovados", value: dre.paymentFees, previous: prevDre?.paymentFees, sign: "minus", share: true },
    { label: "Custo dos produtos", hint: "material e embalagem comprados", value: dre.cogs, previous: prevDre?.cogs, sign: "minus", share: true },
    { label: "Lucro bruto", value: grossProfit, previous: prevDre ? prevGross : undefined, strong: true, tone: true, share: true },
    { label: "Despesas operacionais", hint: "energia, assinaturas, chip e outras", value: dre.operatingExpenses, previous: prevDre?.operatingExpenses, sign: "minus", share: true },
    { label: "Lucro operacional", value: dre.operatingProfit, previous: prevDre?.operatingProfit, strong: true, tone: true, share: true },
  ];

  const monthly = monthlyResults(d.orders, d.expenses, new Date(), 12);
  const channelRows = channelResults(orders);
  const categories = categoryBreakdown(expenses, d.categoryNames);
  const maxCategory = Math.max(1, ...categories.map((c) => c.total));
  // Payback, meta e limite do MEI olham o período todo.
  const payback = investmentPayback(d.orders, d.expenses);
  const goal = growthGoal(d.orders, d.finance.growthMultiplier, d.finance.growthMonths);
  const mei = meiYearProgress(d.orders, d.finance.meiAnnualLimit);
  // Ponto de equilíbrio: custo fixo (despesas operacionais médias mais as parcelas de equipamento do mês) dividido pela margem.
  const currentMonth = d.today.slice(0, 7);
  const equipmentThisMonth = round2(
    payableRows(d.expenses, d.today, d.autoPay)
      .filter((r) => r.category === "equipamento" && r.day.slice(0, 7) === currentMonth)
      .reduce((sum, r) => sum + r.amount, 0),
  );
  const balance = breakEven(monthly, currentMonth, equipmentThisMonth);
  const stock = stockValue(d.products, d.orders, d.today, d.finance.stockIdleDays);
  // Exportação para o contador: o mês escolhido (se houver), o ano e tudo.
  const exportYear = (selectedMonth || currentMonth).slice(0, 4);
  const exportPeriods = [
    ...(selectedMonth ? [{ label: monthLabel(selectedMonth), query: `mes=${selectedMonth}` }] : []),
    { label: `Ano ${exportYear}`, query: `ano=${exportYear}` },
    { label: "Tudo", query: "" },
  ];

  return (
    <div>
      <h1 className="font-display mb-2 text-2xl sm:text-3xl">Resultado</h1>
      <p className="mb-6 max-w-2xl text-sm text-graphite">
        Quanto a loja ganhou ou perdeu, pelo dia da venda e da compra. Uma compra parcelada entra inteira no mês em que foi feita; para ver quando o dinheiro de fato sai, use Caixa.
      </p>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-mist p-4">
        <MonthFilter value={selectedMonth} options={options} basePath="/admin/financas/resultado" />
        <p className="text-xs text-graphite">{selectedMonth ? `Mostrando só ${monthLabel(selectedMonth)}. Payback, meta e limite do MEI continuam do período todo.` : "Mostrando todos os meses. Escolha um mês para ver só ele e comparar com o anterior."}</p>
      </div>

      <Section title={selectedMonth ? `Resultado de ${monthLabel(selectedMonth)}` : "Resultado de todos os meses"}>
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[460px] text-sm">
            <thead>
              <tr className="border-b border-mist text-left text-xs text-graphite">
                <th className="px-4 py-3 font-medium">Linha</th>
                <th className="px-4 py-3 text-right font-medium">Valor</th>
                <th className="px-4 py-3 text-right font-medium">% da receita</th>
                {hasPrev ? <th className="px-4 py-3 text-right font-medium">Mês anterior</th> : null}
                {hasPrev ? <th className="px-4 py-3 text-right font-medium">Variação</th> : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.label} className={`border-b border-mist last:border-0 ${line.strong ? "bg-mist/30" : ""}`}>
                  <td className={`px-4 py-3 ${line.strong ? "font-medium" : ""}`}>
                    {line.sign === "minus" ? <span className="mr-1 text-graphite">−</span> : null}
                    {line.label}
                    {line.hint ? <span className="block text-xs font-normal text-graphite">{line.hint}</span> : null}
                  </td>
                  <td className={`px-4 py-3 text-right ${line.strong ? "font-medium" : ""} ${line.tone ? (line.value >= 0 ? "text-petrol" : "text-red-500") : ""}`}>{formatPrice(line.value)}</td>
                  <td className="px-4 py-3 text-right text-graphite">{line.share ? pct(line.value, dre.grossRevenue) : ""}</td>
                  {hasPrev ? <td className="px-4 py-3 text-right text-graphite">{line.previous !== undefined ? formatPrice(line.previous) : ""}</td> : null}
                  {hasPrev ? <td className="px-4 py-3 text-right text-graphite">{line.previous !== undefined ? change(line.value, line.previous) : ""}</td> : null}
                </tr>
              ))}
              <tr className="border-t border-mist text-graphite">
                <td className="px-4 py-3">
                  Equipamento
                  <span className="block text-xs">investimento, fica fora do lucro operacional</span>
                </td>
                <td className="px-4 py-3 text-right">{formatPrice(equipment)}</td>
                <td className="px-4 py-3" />
                {hasPrev ? <td className="px-4 py-3" /> : null}
                {hasPrev ? <td className="px-4 py-3" /> : null}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-graphite">
          {dre.operatingMarginPct !== null ? `Margem operacional de ${num(dre.operatingMarginPct)}%. ` : ""}Total gasto no período, com equipamento: <strong className="text-ink">{formatPrice(totalSpent)}</strong>.
        </p>
        {operating.length > 0 ? (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-petrol">Ver as {operating.length} despesa(s) operacionais</summary>
            <ul className="mt-2 divide-y divide-mist border-y border-mist">
              {operating.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">
                    {new Date(e.purchaseDate).toLocaleDateString("pt-BR", { timeZone: "UTC" })} · {e.description} <span className="text-graphite">({expenseCategoryLabel(e, d.categoryNames)})</span>
                  </span>
                  <span className="shrink-0">{formatPrice(e.totalValue)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Section>

      <Section title="Mês a mês" hint="Os últimos 12 meses lado a lado, do mais recente para o mais antigo.">
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-mist text-left text-xs text-graphite">
                <th className="px-4 py-3 font-medium">Mês</th>
                <th className="px-4 py-3 text-right font-medium">Receita</th>
                <th className="px-4 py-3 text-right font-medium">Custo dos produtos</th>
                <th className="px-4 py-3 text-right font-medium">Despesas</th>
                <th className="px-4 py-3 text-right font-medium">Equipamento</th>
                <th className="px-4 py-3 text-right font-medium">Lucro</th>
                <th className="px-4 py-3 text-right font-medium">Margem</th>
              </tr>
            </thead>
            <tbody>
              {monthly.map((m) => (
                <tr key={m.key} className="border-b border-mist last:border-0">
                  <td className="px-4 py-2.5 capitalize">
                    {m.label}
                    {m.current ? <span className="ml-1 text-xs text-graphite">(em andamento)</span> : null}
                  </td>
                  <td className="px-4 py-2.5 text-right">{formatPrice(m.revenue)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{formatPrice(m.cogs)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{formatPrice(m.opex)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{formatPrice(m.equipment)}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${m.profit >= 0 ? "text-petrol" : "text-red-500"}`}>{formatPrice(m.profit)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{m.marginPct !== null ? `${Math.round(m.marginPct)}%` : "sem receita"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note>O lucro já desconta as taxas de pagamento. Equipamento aparece à parte porque é investimento.</Note>
      </Section>

      {channelRows.length > 0 ? (
        <Section title="Resultado por canal de venda">
          <div className="overflow-x-auto border border-mist">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-mist text-xs text-graphite">
                  <th className="px-4 py-3 font-medium">Canal</th>
                  <th className="px-4 py-3 text-right font-medium">Vendas</th>
                  <th className="px-4 py-3 text-right font-medium">Faturamento</th>
                  <th className="px-4 py-3 text-right font-medium">Taxas</th>
                  <th className="px-4 py-3 text-right font-medium">Você recebe</th>
                  <th className="px-4 py-3 text-right font-medium">Ticket médio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-mist">
                {channelRows.map((row) => (
                  <tr key={row.channel}>
                    <td className="px-4 py-3 font-medium">{CHANNEL_LABELS[row.channel]}</td>
                    <td className="px-4 py-3 text-right">{row.count}</td>
                    <td className="px-4 py-3 text-right">{formatPrice(row.revenue)}</td>
                    <td className="px-4 py-3 text-right text-graphite">{row.fees > 0 ? formatPrice(row.fees) : "Sem taxa"}</td>
                    <td className="px-4 py-3 text-right font-medium">{formatPrice(row.net)}</td>
                    <td className="px-4 py-3 text-right text-graphite">{formatPrice(row.averageTicket)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      {categories.length > 0 ? (
        <Section title={`Gastos por categoria (${selectedMonth ? monthLabel(selectedMonth) : "total"})`}>
          <ul className="space-y-3 border border-mist p-5">
            {categories.map((c) => (
              <li key={c.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink">{c.label}</span>
                  <span className="text-graphite">{formatPrice(c.total)}</span>
                </div>
                <div className="mt-1 h-1 w-full bg-mist">
                  <div className="h-1 bg-sand" style={{ width: `${(c.total / maxCategory) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Investimento, metas e limite">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="border border-mist p-5">
            <p className="label-caps text-[11px] text-graphite">Payback do investimento</p>
            <p className="font-display mt-2 text-2xl">{payback.paybackMonths !== null ? `${num(payback.paybackMonths)} meses` : payback.totalInvested === 0 ? "Sem investimento" : "Sem lucro ainda"}</p>
            <p className="mt-1 text-xs text-graphite">
              {formatPrice(payback.totalInvested)} investidos em equipamento · lucro médio de {formatPrice(payback.avgMonthlyProfit)}/mês
            </p>
            {payback.recoveredPct !== null ? (
              <div className="mt-3">
                <ProgressBar pct={payback.recoveredPct} />
                <p className="mt-1 text-xs text-graphite">{num(payback.recoveredPct)}% do investimento recuperado</p>
              </div>
            ) : null}
          </div>
          <div className="border border-mist p-5">
            <p className="label-caps text-[11px] text-graphite">
              Meta: {d.finance.growthMultiplier}x em {d.finance.growthMonths} meses
            </p>
            <p className="font-display mt-2 text-2xl">{formatPrice(goal.targetMonthly)}/mês</p>
            <p className="mt-1 text-xs text-graphite">
              Partindo de {formatPrice(goal.baselineMonthly)}/mês{goal.monthsOfData < 3 ? " (ainda com pouco histórico, o cálculo melhora conforme os meses passam)" : ""}
            </p>
            <p className="mt-2 text-xs text-graphite">
              Crescimento mensal necessário: <span className="text-petrol">{num(goal.requiredMonthlyGrowthPct)}%</span>
              {goal.currentGrowthPct !== null ? (
                <>
                  {" "}
                  · atual: <span className={goal.currentGrowthPct >= goal.requiredMonthlyGrowthPct ? "text-petrol" : "text-red-500"}>{num(goal.currentGrowthPct)}%</span>
                </>
              ) : null}
            </p>
          </div>
          {mei ? (
            <div className="border border-mist p-5 sm:col-span-2">
              <p className="label-caps text-[11px] text-graphite">Limite do MEI em {mei.year}</p>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-2xl">{formatPrice(mei.revenue)}</p>
                <p className="text-xs text-graphite">de {formatPrice(mei.limit)} ({mei.pct}%)</p>
              </div>
              <div className="mt-2">
                <ProgressBar pct={mei.pct} tone={mei.level === "acima" ? "negative" : mei.level === "ok" ? "positive" : "warning"} />
              </div>
              <p className="mt-2 text-xs text-graphite">
                {mei.level === "acima" ? "Passou do limite: converse com seu contador sobre o enquadramento. " : `Faltam ${formatPrice(mei.remaining)} para o limite. `}
                {mei.projected !== null ? `No ritmo do ano, o faturamento chega a ${formatPrice(mei.projected)}. ` : ""}O valor do limite se ajusta em Regras da loja, Finanças.
              </p>
            </div>
          ) : null}
        </div>
      </Section>

      <div id="equilibrio" />
      <Section title="Ponto de equilíbrio" hint="Quanto a loja precisa faturar no mês para cobrir o que gasta, qualquer que seja a venda. Abaixo disso o mês dá prejuízo, acima dele sobra lucro.">
        {balance && balance.breakEvenRevenue !== null ? (
          <div className="border border-mist p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-display text-2xl">{formatPrice(balance.breakEvenRevenue)}</p>
              <p className="text-xs text-graphite">
                {formatPrice(balance.currentRevenue)} faturados neste mês ({balance.coveragePct ?? 0}%)
              </p>
            </div>
            <div className="mt-2">
              <ProgressBar pct={balance.coveragePct ?? 0} tone={(balance.coveragePct ?? 0) >= 100 ? "positive" : "warning"} />
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-graphite">Gastos fixos por mês</dt>
                <dd>{formatPrice(balance.fixedMonthly)}</dd>
              </div>
              <div>
                <dt className="text-xs text-graphite">Sobra de cada R$ 100 vendidos</dt>
                <dd>{formatPrice(balance.grossMargin * 100)}</dd>
              </div>
              <div>
                <dt className="text-xs text-graphite">Meses usados no cálculo</dt>
                <dd>{balance.months.map(monthLabel).join(", ")}</dd>
              </div>
            </dl>
            <Note>
              Usa os últimos meses com venda (um mês só de compras, sem venda, não entra). Gastos fixos são o maior entre a média das despesas operacionais (energia, assinaturas, chip...) e a do último mês, mais as parcelas de equipamento que vencem neste mês.
              A sobra de cada venda é o que resta depois do custo dos produtos e das taxas. Equilíbrio é gastos fixos divididos por essa sobra.
            </Note>
          </div>
        ) : (
          <div className="border border-dashed border-mist px-5 py-8 text-center text-xs text-graphite">Ainda não há vendas suficientes para calcular o ponto de equilíbrio.</div>
        )}
      </Section>

      <div id="estoque" />
      <Section
        title="Estoque parado"
        hint={`O dinheiro que está em peças de pronta entrega, a preço de venda (o custo de cada peça ainda não está cadastrado na ficha técnica). Parado é o produto sem vender há ${d.finance.stockIdleDays} dias ou mais, ou que nunca vendeu.`}
      >
        {stock.products === 0 ? (
          <div className="border border-dashed border-mist px-5 py-8 text-center text-xs text-graphite">Nenhum produto de pronta entrega com estoque.</div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div className="border border-mist p-4">
                <p className="label-caps text-[11px] text-graphite">Em estoque</p>
                <p className="font-display mt-2 text-xl">{formatPrice(stock.value)}</p>
                <p className="mt-1 text-xs text-graphite">
                  {stock.units} peça(s), {stock.products} produto(s)
                </p>
              </div>
              <div className="border border-mist p-4">
                <p className="label-caps text-[11px] text-graphite">Parado</p>
                <p className={`font-display mt-2 text-xl ${stock.idleValue > 0 ? "text-sand" : ""}`}>{formatPrice(stock.idleValue)}</p>
                <p className="mt-1 text-xs text-graphite">
                  {stock.idleUnits} peça(s), {stock.idleProducts} produto(s)
                </p>
              </div>
              <div className="border border-mist p-4 sm:col-span-2">
                <p className="label-caps text-[11px] text-graphite">Parado sobre o total</p>
                <p className="font-display mt-2 text-xl">{stock.value > 0 ? Math.round((stock.idleValue / stock.value) * 100) : 0}%</p>
                <div className="mt-2">
                  <ProgressBar pct={stock.value > 0 ? (stock.idleValue / stock.value) * 100 : 0} tone="warning" />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto border border-mist">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-mist text-xs text-graphite">
                    <th className="px-4 py-3 font-medium">Produto</th>
                    <th className="px-4 py-3 text-right font-medium">Estoque</th>
                    <th className="px-4 py-3 text-right font-medium">Preço</th>
                    <th className="px-4 py-3 text-right font-medium">Valor</th>
                    <th className="px-4 py-3 font-medium">Última venda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-mist">
                  {stock.lines.slice(0, 15).map((line) => (
                    <tr key={line.slug}>
                      <td className="px-4 py-2.5">
                        {line.name}
                        <span className="block text-xs text-graphite">
                          {line.categoryName}
                          {line.hidden ? " · rascunho" : ""}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">{line.stock}</td>
                      <td className="px-4 py-2.5 text-right text-graphite">{line.price !== null ? formatPrice(line.price) : "sob consulta"}</td>
                      <td className="px-4 py-2.5 text-right font-medium">{formatPrice(line.value)}</td>
                      <td className="px-4 py-2.5 text-xs text-graphite">
                        {line.lastSaleDay === null ? "nunca vendeu" : `há ${line.daysSinceSale} dia(s)`} {line.idle ? <Badge tone="warning">Parado</Badge> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {stock.lines.length > 15 ? <Note>Mostrando os 15 de maior valor, de {stock.lines.length} produtos. Os demais ficam em Catálogo, Estoque.</Note> : null}
          </>
        )}
      </Section>

      <Section title="Exportar para o contador" hint="Planilhas em CSV que abrem direto no Excel, com acentos e valores no formato brasileiro.">
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[520px] text-left text-sm">
            <tbody className="divide-y divide-mist">
              {EXPORT_KINDS.map((kind) => (
                <tr key={kind.key}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{kind.label}</p>
                    <p className="text-xs text-graphite">{kind.hint}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      {exportPeriods.map((p) => (
                        <a
                          key={p.label}
                          href={`/admin/exportar/financeiro?tipo=${kind.key}${p.query ? `&${p.query}` : ""}`}
                          className="rounded-lg border border-mist px-3 py-1.5 text-xs transition-colors hover:border-petrol hover:text-petrol"
                        >
                          {p.label}
                        </a>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note>Escolha um mês no filtro do topo para exportar só ele.</Note>
      </Section>
    </div>
  );
}
