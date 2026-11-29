import { requireAdminPage } from "@/lib/admin-page-guard";
import Link from "next/link";
import { ForecastBars, KpiCard, ProgressBar, Section, monthLabel, shortDay } from "@/components/admin/finance-ui";
import { projectCash } from "@/lib/cash-flow";
import { buildFinanceAlerts } from "@/lib/finance-alerts";
import { breakEven } from "@/lib/break-even";
import { monthGoalProgress, monthlyResults } from "@/lib/finance-stats";
import { formatPrice } from "@/lib/format";
import { addDaysToDay, payableRows } from "@/lib/installments";
import { meiYearProgress } from "@/lib/mei";
import { round2 } from "@/lib/money";
import { receivableRows, sumBalance } from "@/lib/receivables";
import { stockValue } from "@/lib/stock-value";
import { loadFinanceData } from "@/server/finance-data";

function previousMonthKey(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

/** Visão geral de Finanças: o retrato do dia em poucos números e só o que pede uma ação. O detalhe fica em cada aba. */
export default async function FinanceOverviewPage() {
  await requireAdminPage();
  const d = await loadFinanceData({ products: true });
  const { today, cash, finance } = d;

  const allRows = payableRows(d.expenses, today, d.autoPay);
  const open = allRows.filter((r) => !r.paid);
  const overdue = open.filter((r) => r.day < today);
  const dueSoon = open.filter((r) => r.day >= today && r.day <= addDaysToDay(today, finance.dueSoonDays));
  const next30 = open.filter((r) => r.day >= today && r.day <= addDaysToDay(today, 30));
  const toPay = round2([...overdue, ...next30].reduce((sum, r) => sum + r.amount, 0));
  const overdueTotal = round2(overdue.reduce((sum, r) => sum + r.amount, 0));

  const receivables = receivableRows(d.orders, today, finance.receivableLateDays);
  const lateReceivables = receivables.filter((r) => r.late);
  const toReceive = sumBalance(receivables);

  const forecast = cash.configured ? projectCash(cash.balance, open.map((r) => ({ day: r.day, amount: r.amount })), today, 8) : null;
  const mei = meiYearProgress(d.orders, finance.meiAnnualLimit);
  const alerts = buildFinanceAlerts({ overdue, dueSoon, dueSoonDays: finance.dueSoonDays, lateReceivables, forecast, mei, cashConfigured: cash.configured });

  const monthKey = today.slice(0, 7);
  const results = monthlyResults(d.orders, d.expenses);
  const current = results.find((r) => r.key === monthKey);
  const previous = results.find((r) => r.key === previousMonthKey(monthKey));
  const profitChange = current && previous && previous.profit !== 0 ? Math.round(((current.profit - previous.profit) / Math.abs(previous.profit)) * 100) : null;
  const equipmentThisMonth = round2(allRows.filter((r) => r.category === "equipamento" && r.day.slice(0, 7) === monthKey).reduce((sum, r) => sum + r.amount, 0));
  const balance = breakEven(results, monthKey, equipmentThisMonth);
  const stock = stockValue(d.products, d.orders, today, finance.stockIdleDays);
  const monthlyGoal = d.settings?.monthlyGoal ?? 0;
  const goal = monthlyGoal > 0 ? monthGoalProgress(d.orders, monthlyGoal) : null;

  return (
    <div>
      <h1 className="font-display mb-2 text-2xl sm:text-3xl">Finanças</h1>
      <p className="mb-6 text-sm text-graphite">O retrato de hoje: quanto há em caixa, o que falta pagar e receber, e o que precisa da sua atenção.</p>

      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="Em caixa"
          value={cash.configured ? formatPrice(cash.balance) : "Sem saldo"}
          tone={cash.configured ? (cash.balance < 0 ? "negative" : "positive") : "warning"}
          sublabel={cash.configured ? `Livre depois de 30 dias de contas: ${formatPrice(round2(cash.balance - next30.reduce((s, r) => s + r.amount, 0) - overdueTotal))}` : "Informe quanto você tem em conta"}
          href="/admin/financas/caixa"
        />
        <KpiCard
          label="A pagar"
          value={formatPrice(toPay)}
          tone={overdue.length > 0 ? "negative" : "neutral"}
          sublabel={overdue.length > 0 ? `${formatPrice(overdueTotal)} atrasado, o resto em 30 dias` : "Contas dos próximos 30 dias, nada atrasado"}
          href="/admin/financas/pagar"
        />
        <KpiCard
          label="A receber"
          value={formatPrice(toReceive)}
          tone={lateReceivables.length > 0 ? "warning" : "neutral"}
          sublabel={receivables.length > 0 ? `${receivables.length} pedido(s) em aberto${lateReceivables.length > 0 ? `, ${lateReceivables.length} parado(s)` : ""}` : "Nenhum pedido com saldo em aberto"}
          href="/admin/financas/receber"
        />
        <KpiCard
          label={`Lucro de ${monthLabel(monthKey).split(" de ")[0]}`}
          value={current ? formatPrice(current.profit) : formatPrice(0)}
          tone={current && current.profit < 0 ? "negative" : "positive"}
          sublabel={
            current
              ? `${current.marginPct !== null ? `${Math.round(current.marginPct)}% de margem` : "Sem vendas no mês"}${profitChange !== null ? ` · ${profitChange >= 0 ? "+" : ""}${profitChange}% sobre o mês anterior` : ""}`
              : "Sem movimento neste mês"
          }
          href="/admin/financas/resultado"
        />
      </div>

      <Section title="Precisa de atenção">
        {alerts.length === 0 ? (
          <div className="border border-mist px-5 py-6 text-sm">
            <p className="font-medium text-petrol">Tudo em dia</p>
            <p className="mt-1 text-xs text-graphite">Nenhuma conta atrasada, nada vencendo nos próximos {finance.dueSoonDays} dias e nenhum pedido parado.</p>
          </div>
        ) : (
          <ul className="divide-y divide-mist border border-mist">
            {alerts.map((alert) => (
              <li key={alert.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${alert.level === "danger" ? "bg-red-500" : "bg-sand"}`} />
                  <div className="min-w-0">
                    <p className="text-ink">{alert.title}</p>
                    {alert.detail ? <p className="mt-0.5 text-xs text-graphite">{alert.detail}</p> : null}
                  </div>
                </div>
                <Link href={alert.href} className="shrink-0 rounded-lg border border-mist px-3 py-1.5 text-xs transition-colors hover:border-petrol hover:text-petrol">
                  {alert.action}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section
          title="Saldo previsto, próximas 8 semanas"
          hint="Parte do que há em caixa e desconta só as contas já lançadas. Vendas novas e recebimentos ainda não entram."
          action={
            <Link href="/admin/financas/caixa" className="text-xs text-petrol hover:underline">
              Ver previsão completa
            </Link>
          }
        >
          {forecast ? (
            <div className="border border-mist p-4">
              <ForecastBars start={cash.balance} forecast={forecast} />
              <p className="mt-3 text-xs text-graphite">
                {forecast.lowest && forecast.lowest.balance < cash.balance ? (
                  <>
                    Menor saldo previsto: <strong className={forecast.lowest.balance < 0 ? "text-red-500" : "text-ink"}>{formatPrice(forecast.lowest.balance)}</strong> até {shortDay(forecast.lowest.to)}.
                  </>
                ) : (
                  "Nenhuma conta aberta vai reduzir o caixa neste período."
                )}
              </p>
            </div>
          ) : (
            <div className="border border-dashed border-mist px-5 py-8 text-center text-xs text-graphite">
              Informe o saldo em <Link href="/admin/financas/caixa" className="text-petrol hover:underline">Caixa</Link> para ver a previsão.
            </div>
          )}
        </Section>

        <Section title="Metas e limites">
          <div className="space-y-4">
            {goal ? (
              <div className="border border-mist p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm">Meta de {monthLabel(monthKey).split(" de ")[0]}</p>
                  <p className="text-xs text-graphite">
                    {formatPrice(goal.revenue)} de {formatPrice(goal.goal)}
                  </p>
                </div>
                <div className="mt-2">
                  <ProgressBar pct={goal.pct} tone={goal.pct >= 100 ? "positive" : "warning"} />
                </div>
                <p className="mt-2 text-xs text-graphite">
                  {goal.pct >= 100 ? "Meta batida." : `Faltam ${formatPrice(goal.remaining)}${goal.daysLeft > 0 ? `, ${formatPrice(goal.neededPerDay)} por dia nos ${goal.daysLeft} dias que restam` : ""}.`}
                  {goal.projected > 0 ? ` No ritmo de agora, o mês fecha em ${formatPrice(goal.projected)}.` : ""}
                </p>
              </div>
            ) : null}
            {mei ? (
              <div className="border border-mist p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm">Limite do MEI em {mei.year}</p>
                  <p className="text-xs text-graphite">
                    {formatPrice(mei.revenue)} de {formatPrice(mei.limit)}
                  </p>
                </div>
                <div className="mt-2">
                  <ProgressBar pct={mei.pct} tone={mei.level === "acima" ? "negative" : mei.level === "ok" ? "positive" : "warning"} />
                </div>
                <p className="mt-2 text-xs text-graphite">
                  {mei.level === "acima" ? "Passou do limite: converse com seu contador sobre o enquadramento." : `Usou ${mei.pct}% do limite, faltam ${formatPrice(mei.remaining)}.`}
                  {mei.projected !== null ? ` No ritmo do ano, o faturamento chega a ${formatPrice(mei.projected)}.` : ""}
                </p>
              </div>
            ) : null}
            {balance ? (
              <div className="border border-mist p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm">Ponto de equilíbrio do mês</p>
                  <p className="text-xs text-graphite">{balance.breakEvenRevenue !== null ? formatPrice(balance.breakEvenRevenue) : "sem margem para calcular"}</p>
                </div>
                {balance.breakEvenRevenue !== null ? (
                  <>
                    <div className="mt-2">
                      <ProgressBar pct={balance.coveragePct ?? 0} tone={(balance.coveragePct ?? 0) >= 100 ? "positive" : "warning"} />
                    </div>
                    <p className="mt-2 text-xs text-graphite">
                      Faturado no mês: {formatPrice(balance.currentRevenue)} ({balance.coveragePct ?? 0}% do equilíbrio). Cobrir {formatPrice(balance.fixedMonthly)} de gastos fixos com {Math.round(balance.grossMargin * 100)}% de margem exige esse faturamento.{" "}
                      <Link href="/admin/financas/resultado#equilibrio" className="text-petrol hover:underline">
                        Como é calculado
                      </Link>
                    </p>
                  </>
                ) : null}
              </div>
            ) : null}
            {stock.products > 0 ? (
              <div className="border border-mist p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm">Estoque de pronta entrega</p>
                  <p className="text-xs text-graphite">{formatPrice(stock.value)} a preço de venda</p>
                </div>
                <p className="mt-2 text-xs text-graphite">
                  {stock.units} peça(s) em {stock.products} produto(s).{" "}
                  {stock.idleProducts > 0 ? `${formatPrice(stock.idleValue)} (${stock.value > 0 ? Math.round((stock.idleValue / stock.value) * 100) : 0}%) está em produtos que nunca venderam ou não vendem há ${finance.stockIdleDays} dias ou mais.` : "Tudo vendeu recentemente."}{" "}
                  <Link href="/admin/financas/resultado#estoque" className="text-petrol hover:underline">
                    Ver produtos
                  </Link>
                </p>
              </div>
            ) : null}
            {!goal && !mei && !balance && stock.products === 0 ? <p className="text-xs text-graphite">Defina a meta mensal em Configurações e o limite do MEI em Regras da loja, Finanças, para acompanhar aqui.</p> : null}
          </div>
        </Section>
      </div>
    </div>
  );
}
