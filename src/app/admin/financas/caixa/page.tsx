import { requireAdminPage } from "@/lib/admin-page-guard";
import Link from "next/link";
import { CashCard } from "@/components/admin/cash-card";
import { EmptyBlock, ForecastBars, Note, Section, formatDay, monthLabel, shortDay } from "@/components/admin/finance-ui";
import { MonthFilter } from "@/components/admin/month-filter";
import { cashStatement, projectCash, realizedCashByMonth, receiptEvents } from "@/lib/cash-flow";
import { formatPrice } from "@/lib/format";
import { expenseCashOutflowRows, payableRows } from "@/lib/installments";
import { round2 } from "@/lib/money";
import { receivableRows } from "@/lib/receivables";
import { loadFinanceData } from "@/server/finance-data";

const STATEMENT_LIMIT = 150;

export default async function CashPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireAdminPage();
  const { mes } = await searchParams;
  const d = await loadFinanceData();
  const { today, cash } = d;
  const currentMonth = today.slice(0, 7);
  // O extrato mostra o mês atual por padrão; "all" mostra tudo.
  const selected = mes === "all" ? "" : mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : currentMonth;

  const receipts = receiptEvents(d.orders, d.payments);
  const outflows = expenseCashOutflowRows(d.expenses, today, d.autoPay);
  const realizedAll = realizedCashByMonth(receipts, outflows, today, 6);
  // Meses antes do primeiro movimento só poluem a tabela: começa no primeiro mês com entrada ou saída (o mês atual sempre aparece).
  const firstActive = realizedAll.findIndex((m) => m.inflow !== 0 || m.outflow !== 0);
  const realized = realizedAll.slice(firstActive === -1 ? realizedAll.length - 1 : firstActive);
  const open = payableRows(d.expenses, today, d.autoPay).filter((r) => !r.paid);
  const forecast = cash.configured ? projectCash(cash.balance, open.map((r) => ({ day: r.day, amount: r.amount })), today, 8) : null;

  // Saldos com data combinada: dão uma segunda previsão, "com os recebimentos combinados".
  const agreed = receivableRows(d.orders, today, d.finance.receivableLateDays)
    .filter((r) => r.dueDay)
    .map((r) => ({ day: r.dueDay as string, amount: r.balance }));
  const forecastWithAgreed = cash.configured && agreed.length > 0 ? projectCash(cash.balance, open.map((r) => ({ day: r.day, amount: r.amount })), today, 8, agreed) : null;
  const agreedTotal = round2(agreed.reduce((sum, r) => sum + r.amount, 0));

  const statement = cashStatement(receipts, outflows, selected || null, d.categoryNames);
  const shown = statement.slice(0, STATEMENT_LIMIT);
  const monthKeys = Array.from(new Set([...receipts.map((r) => r.day.slice(0, 7)), ...outflows.map((o) => o.day.slice(0, 7)), currentMonth])).sort((a, b) => b.localeCompare(a));
  const options = [...monthKeys.map((key) => ({ value: key, label: monthLabel(key) })), { value: "all", label: "Todos os meses" }];
  const entered = round2(statement.filter((e) => e.kind === "entrada").reduce((sum, e) => sum + e.amount, 0));
  const left = round2(statement.filter((e) => e.kind === "saida").reduce((sum, e) => sum + -e.amount, 0));

  return (
    <div>
      <h1 className="font-display mb-2 text-2xl sm:text-3xl">Caixa</h1>
      <p className="mb-6 max-w-2xl text-sm text-graphite">O dinheiro que de fato entrou e saiu, o saldo de hoje e até onde o caixa segura nas próximas semanas.</p>

      <CashCard position={cash} today={today} committed={d.committed30} />

      <Section
        title="Saldo previsto, próximas 8 semanas"
        hint="Parte do que há em caixa e desconta as contas ainda não pagas (as atrasadas já na primeira semana). Vendas novas e recebimentos futuros NÃO entram: é até onde o caixa segura só com o que já foi lançado."
      >
        {forecast ? (
          <div className="border border-mist p-4">
            <ForecastBars start={cash.balance} forecast={forecast} />
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-graphite">Em caixa hoje</dt>
                <dd>{formatPrice(cash.balance)}</dd>
              </div>
              <div>
                <dt className="text-xs text-graphite">A pagar no período</dt>
                <dd>{formatPrice(forecast.totalDue)}</dd>
              </div>
              <div>
                <dt className="text-xs text-graphite">Menor saldo previsto</dt>
                <dd className={forecast.lowest && forecast.lowest.balance < 0 ? "text-red-500" : ""}>{forecast.lowest ? `${formatPrice(forecast.lowest.balance)} até ${shortDay(forecast.lowest.to)}` : "sem previsão"}</dd>
              </div>
              <div>
                <dt className="text-xs text-graphite">Já atrasado</dt>
                <dd className={forecast.overdue > 0 ? "text-red-500" : ""}>{formatPrice(forecast.overdue)}</dd>
              </div>
            </dl>
            {forecastWithAgreed && forecastWithAgreed.lowest ? (
              <p className="mt-3 text-xs text-graphite">
                Contando os {formatPrice(agreedTotal)} que clientes combinaram de pagar, o menor saldo previsto seria <strong className={forecastWithAgreed.lowest.balance < 0 ? "text-red-500" : "text-ink"}>{formatPrice(forecastWithAgreed.lowest.balance)}</strong> até {shortDay(forecastWithAgreed.lowest.to)}. Datas combinadas se definem em A receber.
              </p>
            ) : null}
            {forecast.firstNegative ? (
              <p className="mt-3 text-xs text-red-500">
                Sem entrar dinheiro novo, o caixa fica negativo até {shortDay(forecast.firstNegative.to)}. <Link href="/admin/financas/pagar" className="underline">Ver contas</Link>
              </p>
            ) : null}
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-petrol">Ver semana a semana</summary>
              <ul className="mt-2 divide-y divide-mist">
                {forecast.points.map((p) => (
                  <li key={p.index} className="flex items-center justify-between gap-3 py-1.5">
                    <span>
                      {shortDay(p.from)} a {shortDay(p.to)}
                      {p.due > 0 ? <span className="text-graphite"> · vencem {formatPrice(p.due)}</span> : null}
                    </span>
                    <span className={p.balance < 0 ? "text-red-500" : ""}>{formatPrice(p.balance)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        ) : (
          <EmptyBlock title="Informe o saldo para ver a previsão">Use “Acertar saldo com o extrato” no quadro Em caixa acima.</EmptyBlock>
        )}
      </Section>

      <Section title="Entrou e saiu, mês a mês" hint="Pelo dia em que o dinheiro se mexeu: venda vale quando foi paga (sinal e saldo separados) e despesa quando foi paga, parcela por parcela. O resultado, em Resultado, usa o dia da venda e da compra.">
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-mist text-left">
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Mês</th>
                <th className="label-caps px-4 py-3 text-right text-[11px] text-graphite">Entrou</th>
                <th className="label-caps px-4 py-3 text-right text-[11px] text-graphite">Taxas</th>
                <th className="label-caps px-4 py-3 text-right text-[11px] text-graphite">Saiu</th>
                <th className="label-caps px-4 py-3 text-right text-[11px] text-graphite">Sobrou</th>
              </tr>
            </thead>
            <tbody>
              {realized.map((m) => (
                <tr key={m.key} className="border-b border-mist last:border-0">
                  <td className="px-4 py-2.5 capitalize">{m.label}</td>
                  <td className="px-4 py-2.5 text-right text-petrol">{formatPrice(m.inflow)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{formatPrice(m.fees)}</td>
                  <td className="px-4 py-2.5 text-right text-graphite">{formatPrice(m.outflow)}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${m.net >= 0 ? "text-petrol" : "text-red-500"}`}>{formatPrice(m.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Extrato" hint="Cada entrada e saída, da mais recente para a mais antiga.">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border border-mist p-4">
          <MonthFilter value={selected || "all"} options={options} basePath="/admin/financas/caixa" />
          <p className="text-xs text-graphite">
            Entrou <strong className="text-petrol">{formatPrice(entered)}</strong> · Saiu <strong className="text-ink">{formatPrice(left)}</strong> · {statement.length} movimento(s)
          </p>
        </div>
        {shown.length === 0 ? (
          <EmptyBlock title="Nenhum movimento neste período" />
        ) : (
          <ul className="divide-y divide-mist border-y border-mist text-sm">
            {shown.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate">{e.title}</p>
                  <p className="text-xs text-graphite">
                    {formatDay(e.day)}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </p>
                </div>
                <span className={`shrink-0 font-medium ${e.kind === "entrada" ? "text-petrol" : "text-ink"}`}>
                  {e.kind === "entrada" ? "+ " : "− "}
                  {formatPrice(Math.abs(e.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
        {statement.length > STATEMENT_LIMIT ? <Note>Mostrando os {STATEMENT_LIMIT} mais recentes. Escolha um mês para ver os outros.</Note> : null}
      </Section>
    </div>
  );
}
