import { requireAdminPage } from "@/lib/admin-page-guard";
import Link from "next/link";
import { EmptyBlock, FilterChip, KpiCard, Note, Section, formatDay, monthLabel } from "@/components/admin/finance-ui";
import { ExpenseManager } from "@/components/admin/expense-manager";
import { MonthFilter } from "@/components/admin/month-filter";
import { PayableList } from "@/components/admin/payable-list";
import { AssignCardList, type UnnamedPurchase } from "@/components/admin/assign-card-list";
import { PayInvoiceButton } from "@/components/admin/pay-invoice-button";
import { RecurringExpenseManager } from "@/components/admin/recurring-expense-manager";
import { formatPrice } from "@/lib/format";
import { addDaysToDay, payableRows } from "@/lib/installments";
import { round2 } from "@/lib/money";
import { PAYABLE_FILTERS, UNNAMED_CARD, cardInvoices, parsePayableFilter, payableCounts, payableMatches, sortPayables } from "@/lib/payables";
import { suggestRecurring, type RecurringSuggestion } from "@/lib/recurring-suggestions";
import { loadFinanceData, type FinanceData } from "@/server/finance-data";

const VIEWS = [
  { key: "contas", label: "Contas" },
  { key: "faturas", label: "Faturas dos cartões" },
  { key: "recorrentes", label: "Recorrentes" },
  { key: "despesas", label: "Todas as despesas" },
] as const;

type View = (typeof VIEWS)[number]["key"];

const PAID_LIMIT = 100;

export default async function PayablesPage({ searchParams }: { searchParams: Promise<{ ver?: string; filtro?: string; mes?: string }> }) {
  await requireAdminPage();
  const params = await searchParams;
  const view: View = VIEWS.some((v) => v.key === params.ver) ? (params.ver as View) : "contas";
  const filter = parsePayableFilter(params.filtro);
  const selectedMonth = params.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes) ? params.mes : "";

  const d = await loadFinanceData();
  const { today } = d;
  const rows = payableRows(d.expenses, today, d.autoPay);
  const counts = payableCounts(rows, today);
  const month = today.slice(0, 7);
  const paidThisMonth = round2(rows.filter((r) => r.paid && !r.simple && (r.paidOn ?? r.day).slice(0, 7) === month).reduce((sum, r) => sum + r.amount, 0) + rows.filter((r) => r.simple && r.day.slice(0, 7) === month).reduce((sum, r) => sum + r.amount, 0));
  const in7 = rows.filter((r) => !r.paid && r.day >= today && r.day <= addDaysToDay(today, 7));

  const linkTo = (next: Partial<{ ver: string; filtro: string }>) => {
    const query = new URLSearchParams();
    const nextView = next.ver ?? view;
    if (nextView !== "contas") query.set("ver", nextView);
    if (next.filtro && next.filtro !== "abertas") query.set("filtro", next.filtro);
    const text = query.toString();
    return text ? `/admin/financas/pagar?${text}` : "/admin/financas/pagar";
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display mb-2 text-2xl sm:text-3xl">A pagar</h1>
          <p className="max-w-2xl text-sm text-graphite">Tudo o que a loja deve pagar, com vencimento: contas, parcelas e faturas dos cartões. Marque como paga no dia em que o dinheiro saiu.</p>
        </div>
        <Link href="/admin/financas/pagar?ver=despesas#exp-form" className="rounded-lg bg-petrol px-4 py-2 text-sm font-semibold">
          + Nova conta
        </Link>
      </div>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Visões de A pagar">
        {VIEWS.map((v) => (
          <FilterChip key={v.key} href={linkTo({ ver: v.key })} active={view === v.key} label={v.label} count={v.key === "recorrentes" && d.recurring.length > 0 ? d.recurring.length : undefined} />
        ))}
      </nav>

      {view === "contas" ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <KpiCard label="Atrasadas" value={formatPrice(counts.atrasadas.total)} tone={counts.atrasadas.count > 0 ? "negative" : "neutral"} sublabel={`${counts.atrasadas.count} conta(s)`} href={linkTo({ filtro: "atrasadas" })} />
            <KpiCard label="Próximos 7 dias" value={formatPrice(counts["7dias"].total)} sublabel={`${in7.length} conta(s)`} href={linkTo({ filtro: "7dias" })} />
            <KpiCard label="Em aberto, no total" value={formatPrice(counts.abertas.total)} sublabel={`${counts.abertas.count} parcela(s) e fatura(s)`} href={linkTo({ filtro: "abertas" })} />
            <KpiCard label="Pago este mês" value={formatPrice(paidThisMonth)} tone="positive" sublabel={monthLabel(month)} href={linkTo({ filtro: "pagas" })} />
          </div>

          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar contas">
            {PAYABLE_FILTERS.map((f) => (
              <FilterChip key={f.key} href={linkTo({ filtro: f.key })} active={filter === f.key} label={f.label} count={counts[f.key].count} tone={f.key === "atrasadas" ? "danger" : undefined} />
            ))}
          </div>

          {(() => {
            const filtered = sortPayables(rows.filter((r) => payableMatches(r, filter, today)), filter);
            const shown = filter === "pagas" ? filtered.slice(0, PAID_LIMIT) : filtered;
            if (shown.length === 0) {
              return (
                <EmptyBlock title={filter === "atrasadas" ? "Nenhuma conta atrasada" : filter === "pagas" ? "Nada pago ainda" : "Nenhuma conta nesta visão"}>
                  {filter === "abertas" ? "Contas em aberto aparecem aqui. Compras no cartão, parceladas ou em boleto entram pelo vencimento." : "Troque o filtro acima para ver as outras."}
                </EmptyBlock>
              );
            }
            return (
              <>
                <p className="mb-2 text-sm">
                  <strong>{formatPrice(round2(shown.reduce((sum, r) => sum + r.amount, 0)))}</strong> <span className="text-graphite">em {shown.length} linha(s)</span>
                </p>
                <PayableList rows={shown} today={today} categoryNames={d.categoryNames} />
                {filter === "pagas" && filtered.length > PAID_LIMIT ? <Note>Mostrando as {PAID_LIMIT} mais recentes de {filtered.length}. Veja todas em Todas as despesas.</Note> : null}
              </>
            );
          })()}
          {d.autoPay ? (
            <Note>Hoje as parcelas vencidas contam como pagas sozinhas. Para marcar uma por uma, desligue “Parcela vencida conta como paga sozinha” em Configurações, Regras da loja, Finanças.</Note>
          ) : (
            <Note>As contas só saem do caixa quando você marca como paga. A regra pode ser mudada em Configurações, Regras da loja, Finanças.</Note>
          )}
        </>
      ) : null}

      {view === "faturas" ? (
        <FaturasView rows={rows} today={today} d={d} />
      ) : null}

      {view === "recorrentes" ? (
        <Section title="Despesas que se repetem todo mês" hint="Energia, chip, assinaturas (como Vercel e Uazapi): lançadas sozinhas, uma por mês, no dia escolhido.">
          <RecurringExpenseManager items={d.recurring} currentMonth={month} categories={d.categories} suggestions={recurringSuggestions(d)} />
        </Section>
      ) : null}

      {view === "despesas" ? <ExpensesView d={d} selectedMonth={selectedMonth} /> : null}
    </div>
  );
}

/** Sugestões de despesa recorrente: as que se repetem nos lançamentos e o DAS do MEI (vence todo dia 20), se ainda não houver. */
function recurringSuggestions(d: FinanceData): RecurringSuggestion[] {
  const found = suggestRecurring(d.expenses, d.recurring);
  const hasDas = [...d.recurring, ...d.expenses].some((x) => /\bdas\b/i.test(x.description));
  if (d.finance.meiAnnualLimit > 0 && !hasDas) {
    found.push({ description: "DAS do MEI", amount: 0, dayOfMonth: 20, category: "operacional", categoryId: "fcat_impostos", months: [], reason: "Imposto mensal do MEI, vence todo dia 20. Informe o valor da guia." });
  }
  return found;
}

function FaturasView({ rows, today, d }: { rows: ReturnType<typeof payableRows>; today: string; d: FinanceData }) {
  const invoices = cardInvoices(rows);
  const unnamed = invoices.filter((i) => !i.named);
  const unnamedCount = unnamed.reduce((sum, i) => sum + i.rows.length, 0);
  const unnamedIds = new Set(unnamed.flatMap((i) => i.rows.map((r) => r.expenseId)));
  const unnamedPurchases: UnnamedPurchase[] = d.expenses
    .filter((e) => unnamedIds.has(e.id))
    .map((e) => ({ id: e.id, description: e.description, total: e.totalValue, installments: e.installments ?? 1, purchaseDay: e.purchaseDate.slice(0, 10) }));
  const cardNames = d.cards.filter((c) => c.active).map((c) => c.name);
  const months = [...new Set(invoices.map((i) => i.month))];

  if (invoices.length === 0) {
    return <EmptyBlock title="Nenhuma fatura em aberto">Compras no cartão aparecem aqui, agrupadas por cartão e mês de vencimento.</EmptyBlock>;
  }
  return (
    <>
      {unnamedCount > 0 ? (
        <div className="mb-6 border border-sand/50 bg-sand/10 px-4 py-3 text-xs text-sand">
          {unnamedCount} parcela(s) de compras no cartão estão sem o nome do cartão e ficam juntas em “{UNNAMED_CARD}”. Escolha o cartão de cada compra abaixo para separar a fatura de cada um.
        </div>
      ) : null}
      {unnamedPurchases.length > 0 ? (
        <div className="mb-8">
          <h2 className="label-caps mb-2 text-[11px] text-graphite">Compras sem cartão ({unnamedPurchases.length})</h2>
          <AssignCardList purchases={unnamedPurchases} cards={cardNames} />
        </div>
      ) : null}
      <div className="space-y-8">
        {months.map((m) => {
          const list = invoices.filter((i) => i.month === m);
          return (
            <section key={m}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold capitalize">{monthLabel(m)}</h2>
                <p className="text-xs text-graphite">
                  Total <strong className="text-ink">{formatPrice(round2(list.reduce((s, i) => s + i.total, 0)))}</strong>
                </p>
              </div>
              <ul className="divide-y divide-mist border border-mist">
                {list.map((inv) => {
                  const days = inv.rows.map((r) => r.day).sort();
                  const overdue = inv.rows.some((r) => r.overdue);
                  return (
                    <li key={`${inv.month}-${inv.card}`} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {inv.card} {overdue ? <span className="ml-1 text-xs font-normal text-red-500">atrasada</span> : null}
                          </p>
                          <p className="text-xs text-graphite">
                            {inv.rows.length} compra(s) · {days[0] === days[days.length - 1] ? `vence ${formatDay(days[0])}` : `vence entre ${formatDay(days[0])} e ${formatDay(days[days.length - 1])}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-3">
                          <span className="font-display text-lg">{formatPrice(inv.total)}</span>
                          <PayInvoiceButton items={inv.rows.map((r) => ({ id: r.expenseId, number: r.number }))} total={inv.total} today={today} />
                        </div>
                      </div>
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer text-petrol">Ver as compras desta fatura</summary>
                        <div className="mt-2">
                          <PayableList rows={inv.rows} today={today} categoryNames={d.categoryNames} />
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <Note>Marcar uma parcela de um mês como paga também conta como paga as parcelas anteriores da mesma compra: não se paga a 2ª sem ter pago a 1ª.</Note>
    </>
  );
}

function ExpensesView({ d, selectedMonth }: { d: FinanceData; selectedMonth: string }) {
  // Gastos são datas sem horário (meia-noite UTC): valem pelo calendário, sem deslocar fuso.
  const expenseMonth = (e: { purchaseDate: string }) => new Date(e.purchaseDate).toISOString().slice(0, 7);
  const monthKeys = Array.from(new Set([...d.expenses.map(expenseMonth), d.today.slice(0, 7)])).sort((a, b) => b.localeCompare(a));
  const options = [{ value: "", label: "Todos os meses" }, ...monthKeys.map((key) => ({ value: key, label: monthLabel(key) }))];
  const expenses = selectedMonth ? d.expenses.filter((e) => expenseMonth(e) === selectedMonth) : d.expenses;
  const total = round2(expenses.reduce((sum, e) => sum + e.totalValue, 0));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-mist p-4">
        <MonthFilter value={selectedMonth} options={options} basePath="/admin/financas/pagar" extra={{ ver: "despesas" }} />
        <p className="text-xs text-graphite">
          {expenses.length} despesa(s), somando <strong className="text-ink">{formatPrice(total)}</strong>, pela data da compra.
        </p>
      </div>
      <ExpenseManager expenses={expenses} today={d.today} autoPay={d.autoPay} categories={d.categories} cards={d.cards} />
    </>
  );
}
