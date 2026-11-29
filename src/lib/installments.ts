import { round2 } from "@/lib/money";
import type { Expense } from "@/server/types";

/**
 * Uma parcela de uma compra: o dia do vencimento (AAAA-MM-DD) e quanto vale.
 * `paidOn` aparece quando ela foi marcada como paga antes do vencimento (o dia em que o dinheiro saiu).
 * `immediate` é a compra à vista sem vencimento informado (Pix, dinheiro, débito): sai do caixa no dia da compra.
 */
export type Installment = {
  number: number;
  of: number;
  day: string;
  amount: number;
  paidOn?: string;
  immediate: boolean;
  adjusted: boolean;
  /** Paga porque uma parcela seguinte da mesma compra já foi marcada como paga (não se paga a 2ª sem ter pago a 1ª). */
  paidBefore?: boolean;
  /** Dia em que a parcela seguinte foi marcada como paga: a anterior estava paga, no mais tardar, nesse dia. */
  paidBeforeOn?: string;
  /** Hora (ISO) em que o dinheiro saiu, quando se sabe: lançamento da compra à vista ou marcação da parcela como paga. */
  cashAt?: string;
};

type InstallmentExpense = Pick<Expense, "totalValue" | "purchaseDate" | "installments" | "firstDueDate" | "paidInstallments" | "paidInstallmentsAt" | "installmentAmounts" | "paymentMethod"> & { createdAt?: string };

export const PAYMENT_METHODS = [
  { value: "pix", label: "Pix" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "debito", label: "Débito" },
  { value: "cartao", label: "Cartão de crédito" },
  { value: "boleto", label: "Boleto (vence depois)" },
] as const;

export function paymentMethodLabel(method?: string) {
  return PAYMENT_METHODS.find((m) => m.value === method)?.label;
}

/** Soma meses a um dia AAAA-MM-DD; se o dia não existe no mês de destino (31 em fevereiro), cai no último dia dele. */
export function addMonthsToDay(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** Soma dias a um dia AAAA-MM-DD. */
export function addDaysToDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Meses AAAA-MM de `from` até `to`, inclusive (no máximo 120). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let cursor = `${from}-01`;
  while (cursor.slice(0, 7) <= to && out.length < 120) {
    out.push(cursor.slice(0, 7));
    cursor = addMonthsToDay(cursor, 1);
  }
  return out;
}

/** Dia do lançamento de uma despesa recorrente no mês: o dia escolhido, ou o último dia do mês se ele não existir (31 em abril). */
export function occurrenceDay(month: string, dayOfMonth: number): string {
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(Math.min(dayOfMonth, lastDay)).padStart(2, "0")}`;
}

/** Quantas parcelas a compra tem (compra à vista = 1). */
export function installmentCount(expense: Pick<Expense, "installments">) {
  return Math.max(1, Math.floor(expense.installments ?? 1));
}

/** Tem cronograma próprio (parcelada, ou no cartão, que sempre vence depois)? Senão é um gasto simples, na data da compra (Pix, dinheiro, débito). */
export function hasSchedule(expense: Pick<Expense, "installments" | "firstDueDate" | "paymentMethod">) {
  return installmentCount(expense) > 1 || Boolean(expense.firstDueDate) || expense.paymentMethod === "cartao";
}

/**
 * Vencimento da 1ª parcela (ou da fatura). Se foi informado, vale. Compra no cartão sem vencimento informado vence no mesmo dia do mês
 * seguinte (a fatura só fecha depois; o dinheiro não sai na hora como no Pix). Os demais casos não têm vencimento próprio.
 */
function firstDueOf(expense: Pick<Expense, "firstDueDate" | "purchaseDate" | "paymentMethod">): string | undefined {
  if (expense.firstDueDate) return expense.firstDueDate.slice(0, 10);
  if (expense.paymentMethod === "cartao") return addMonthsToDay(expense.purchaseDate.slice(0, 10), 1);
  return undefined;
}

/** Vencimento que o sistema usa quando o campo fica em branco numa compra no cartão (para mostrar no formulário). */
export function defaultCardDueDay(purchaseDay: string): string {
  return addMonthsToDay(purchaseDay, 1);
}

/**
 * Cronograma da compra. Sem parcelas nem vencimento é uma parcela só, no dia da compra. Parcelada divide o total em partes iguais,
 * uma por mês a partir do vencimento da 1ª parcela (se não informado, o dia da compra); os centavos que sobram da divisão ficam na
 * última. Parcela com valor ajustado (juros) usa o valor ajustado.
 */
export function expenseInstallments(expense: InstallmentExpense): Installment[] {
  const of = installmentCount(expense);
  const purchaseDay = expense.purchaseDate.slice(0, 10);
  const override = (n: number, amount: number) => {
    const adjusted = expense.installmentAmounts?.[String(n)];
    return adjusted !== undefined ? { amount: round2(adjusted), adjusted: true } : { amount, adjusted: false };
  };
  if (of === 1) {
    const due = firstDueOf(expense);
    const markedOn = expense.paidInstallments?.["1"];
    return [
      {
        number: 1,
        of,
        day: due ?? purchaseDay,
        ...override(1, round2(expense.totalValue)),
        paidOn: markedOn,
        immediate: !due,
        // À vista: saiu quando foi lançada; no cartão marcado como pago: quando foi marcado.
        cashAt: markedOn ? expense.paidInstallmentsAt?.["1"] : !due ? expense.createdAt : undefined,
      },
    ];
  }
  const first = firstDueOf(expense) ?? expense.purchaseDate.slice(0, 10);
  const each = Math.floor(Math.round(expense.totalValue * 100) / of) / 100;
  // Marcou a parcela N como paga: as anteriores já estavam pagas (a maior parcela marcada manda).
  const markedNumbers = Object.keys(expense.paidInstallments ?? {}).map(Number).filter((n) => n >= 1 && n <= of);
  const lastMarked = markedNumbers.length > 0 ? Math.max(...markedNumbers) : 0;
  const lastMarkedOn = lastMarked > 0 ? expense.paidInstallments?.[String(lastMarked)] : undefined;
  const lastMarkedAt = lastMarked > 0 ? expense.paidInstallmentsAt?.[String(lastMarked)] : undefined;
  return Array.from({ length: of }, (_, i) => {
    const paidOn = expense.paidInstallments?.[String(i + 1)];
    return {
      number: i + 1,
      of,
      day: addMonthsToDay(first, i),
      ...override(i + 1, i === of - 1 ? round2(expense.totalValue - each * (of - 1)) : each),
      paidOn,
      immediate: false,
      cashAt: paidOn ? expense.paidInstallmentsAt?.[String(i + 1)] : !paidOn && i + 1 < lastMarked ? lastMarkedAt : undefined,
      ...(!paidOn && i + 1 < lastMarked ? { paidBefore: true, paidBeforeOn: lastMarkedOn } : {}),
    };
  });
}

/**
 * Gasto simples conta no dia da compra, como sempre. Parcela (ou fatura com vencimento) conta como paga quando foi marcada como paga
 * (antecipada) ou quando o vencimento chega.
 */
export function isInstallmentPaid(installment: Installment, today: string, autoPay = true) {
  return installment.immediate || Boolean(installment.paidOn) || Boolean(installment.paidBefore) || (autoPay && installment.day <= today);
}

/** Dia em que o dinheiro sai: o dia em que foi marcada como paga, ou o vencimento. */
export function installmentCashDay(installment: Installment) {
  if (installment.paidOn) return installment.paidOn;
  // Paga por ter uma parcela posterior paga: no vencimento ou, se a posterior foi paga antes disso, nesse dia.
  if (installment.paidBefore && installment.paidBeforeOn && installment.paidBeforeOn < installment.day) return installment.paidBeforeOn;
  return installment.day;
}

/** Saídas de dinheiro de verdade (dia e valor): gasto simples na data da compra, parcelas e faturas pagas ou vencidas. */
export function expenseCashOutflows(expenses: InstallmentExpense[], today: string, autoPay = true): { day: string; amount: number; at?: string }[] {
  return expenses.flatMap((e) =>
    expenseInstallments(e)
      .filter((i) => isInstallmentPaid(i, today, autoPay))
      .map((i) => ({ day: installmentCashDay(i), amount: i.amount, at: i.cashAt })),
  );
}

/** Soma real das parcelas (com ajustes) menos o valor da compra: o que foi pago a mais, em juros. Negativo ou zero = sem juros. */
export function installmentInterest(expense: InstallmentExpense) {
  const total = expenseInstallments(expense).reduce((sum, i) => sum + i.amount, 0);
  return round2(total - expense.totalValue);
}

export type InstallmentSummary = {
  of: number;
  paid: number;
  paidAmount: number;
  remaining: number;
  remainingAmount: number;
  nextDay: string | null;
  nextAmount: number | null;
};

export function installmentSummary(expense: InstallmentExpense, today: string, autoPay = true): InstallmentSummary {
  const all = expenseInstallments(expense);
  const paid = all.filter((i) => isInstallmentPaid(i, today, autoPay));
  const pending = all.filter((i) => !isInstallmentPaid(i, today, autoPay));
  return {
    of: all.length,
    paid: paid.length,
    paidAmount: round2(paid.reduce((sum, i) => sum + i.amount, 0)),
    remaining: pending.length,
    remainingAmount: round2(pending.reduce((sum, i) => sum + i.amount, 0)),
    nextDay: pending[0]?.day ?? null,
    nextAmount: pending[0]?.amount ?? null,
  };
}

export type UpcomingInstallment = {
  expenseId: string;
  description: string;
  number: number;
  of: number;
  day: string;
  amount: number;
  cardName?: string;
};

type UpcomingSource = InstallmentExpense & { id: string; description: string; cardName?: string };

/** Parcelas e faturas que ainda vão vencer e não foram pagas, da mais próxima para a mais distante. */
export function upcomingInstallments(expenses: UpcomingSource[], today: string, autoPay = true): UpcomingInstallment[] {
  return expenses
    .filter(hasSchedule)
    .flatMap((e) =>
      expenseInstallments(e)
        .filter((i) => !isInstallmentPaid(i, today, autoPay))
        .map((i) => ({ expenseId: e.id, description: e.description, number: i.number, of: i.of, day: i.day, amount: i.amount, cardName: e.cardName })),
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.number - b.number);
}

/** Quanto vence nos próximos `days` dias (a partir de hoje) em parcelas e faturas ainda não pagas. */
export function committedWithin(expenses: UpcomingSource[], today: string, days: number, autoPay = true) {
  const limit = addDaysToDay(today, days);
  return round2(upcomingInstallments(expenses, today, autoPay).filter((i) => i.day <= limit).reduce((sum, i) => sum + i.amount, 0));
}

export type MonthBillRow = {
  expenseId: string;
  description: string;
  cardName?: string;
  number: number;
  of: number;
  day: string;
  amount: number;
  paid: boolean;
  /** Dia em que foi marcada como paga antes ou depois do vencimento. */
  paidOn?: string;
  /** Paga porque uma parcela seguinte da mesma compra já foi marcada como paga. */
  paidBefore?: boolean;
  /** Não paga e o vencimento já passou (só acontece com o pagamento automático desligado). */
  overdue: boolean;
};

/** Todas as parcelas e faturas (pagas ou não) como linhas, na ordem do vencimento. */
function allBillRows(expenses: UpcomingSource[], today: string, autoPay: boolean): MonthBillRow[] {
  return expenses
    .filter(hasSchedule)
    .flatMap((e) =>
      expenseInstallments(e).map((i) => {
        const paid = isInstallmentPaid(i, today, autoPay);
        return { expenseId: e.id, description: e.description, cardName: e.cardName, number: i.number, of: i.of, day: i.day, amount: i.amount, paid, paidOn: i.paidOn, paidBefore: i.paidBefore, overdue: !paid && i.day < today };
      }),
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.description.localeCompare(b.description));
}

/** Contas de um mês (AAAA-MM): todas as parcelas e faturas que vencem nele, pagas ou não, na ordem do vencimento. */
export function monthBills(expenses: UpcomingSource[], month: string, today: string, autoPay = true): MonthBillRow[] {
  return allBillRows(expenses, today, autoPay).filter((r) => r.day.slice(0, 7) === month);
}

export type BillsOverview = {
  /** Em aberto de meses anteriores ao mês mostrado (só existe com o pagamento automático desligado ou ao olhar um mês passado). */
  before: MonthBillRow[];
  /** O que vence no mês mostrado, pago ou não. */
  current: MonthBillRow[];
  /** O que ainda está em aberto nos meses seguintes, mês a mês. */
  after: { month: string; total: number; rows: MonthBillRow[] }[];
};

/** Visão das contas em torno de um mês: o que ficou para trás, o que vence nele e o que vem nos meses seguintes. */
export function billsOverview(expenses: UpcomingSource[], month: string, today: string, autoPay = true): BillsOverview {
  const rows = allBillRows(expenses, today, autoPay);
  const after = new Map<string, MonthBillRow[]>();
  for (const r of rows) {
    const key = r.day.slice(0, 7);
    if (key > month && !r.paid) after.set(key, [...(after.get(key) ?? []), r]);
  }
  return {
    before: rows.filter((r) => !r.paid && r.day.slice(0, 7) < month),
    current: rows.filter((r) => r.day.slice(0, 7) === month),
    after: [...after.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, list]) => ({ month: m, total: round2(list.reduce((s, r) => s + r.amount, 0)), rows: list })),
  };
}

export type MonthlyBill = { month: string; total: number; byCard: { card: string; total: number }[] };

/** O que ainda vai vencer em cada mês, separado por cartão (sem nome de cartão, tudo vai em "Cartão"). */
export function billsByMonth(upcoming: UpcomingInstallment[]): MonthlyBill[] {
  const months = new Map<string, Map<string, number>>();
  for (const i of upcoming) {
    const key = i.day.slice(0, 7);
    const cards = months.get(key) ?? new Map<string, number>();
    const card = i.cardName?.trim() || "Cartão";
    cards.set(card, round2((cards.get(card) ?? 0) + i.amount));
    months.set(key, cards);
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, cards]) => ({
      month,
      total: round2([...cards.values()].reduce((sum, v) => sum + v, 0)),
      byCard: [...cards.entries()].map(([card, total]) => ({ card, total })).sort((a, b) => b.total - a.total),
    }));
}

export type PayableRow = MonthBillRow & {
  category: Expense["category"];
  categoryId?: string;
  paymentMethod?: string;
  /** Gasto simples (Pix, dinheiro, débito): já saiu do caixa no dia da compra, não há o que pagar. */
  simple: boolean;
};

type PayableSource = UpcomingSource & Pick<Expense, "category"> & { categoryId?: string };

/**
 * Todas as despesas como linhas de pagamento (parcelas, faturas e também os gastos simples, que já nascem pagos), do vencimento mais
 * antigo para o mais novo. É a base da tela A pagar: filtrar por atrasadas, em aberto, pagas etc. acontece em lib/payables.
 */
export function payableRows(expenses: PayableSource[], today: string, autoPay = true): PayableRow[] {
  return expenses
    .flatMap((e) => {
      const scheduled = hasSchedule(e);
      return expenseInstallments(e).map((i) => {
        const paid = isInstallmentPaid(i, today, autoPay);
        return {
          expenseId: e.id,
          description: e.description,
          cardName: e.cardName,
          number: i.number,
          of: i.of,
          day: i.day,
          amount: i.amount,
          paid,
          paidOn: i.paidOn,
          paidBefore: i.paidBefore,
          overdue: !paid && i.day < today,
          category: e.category,
          categoryId: e.categoryId,
          paymentMethod: e.paymentMethod,
          simple: !scheduled,
        };
      });
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.description.localeCompare(b.description));
}

export type CashOutflowRow = {
  expenseId: string;
  description: string;
  category: Expense["category"];
  categoryId?: string;
  paymentMethod?: string;
  cardName?: string;
  number: number;
  of: number;
  day: string;
  amount: number;
  at?: string;
};

/** Igual a expenseCashOutflows, mas com a descrição de cada saída (para o extrato do caixa). */
export function expenseCashOutflowRows(
  expenses: (InstallmentExpense & { id: string; description: string; category: Expense["category"]; categoryId?: string; cardName?: string })[],
  today: string,
  autoPay = true,
): CashOutflowRow[] {
  return expenses.flatMap((e) =>
    expenseInstallments(e)
      .filter((i) => isInstallmentPaid(i, today, autoPay))
      .map((i) => ({
        expenseId: e.id,
        description: e.description,
        category: e.category,
        categoryId: e.categoryId,
        paymentMethod: e.paymentMethod,
        cardName: e.cardName,
        number: i.number,
        of: i.of,
        day: installmentCashDay(i),
        amount: i.amount,
        at: i.cashAt,
      })),
  );
}
