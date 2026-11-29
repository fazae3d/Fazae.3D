import { defaultCardDueDay } from "@/lib/installments";

export type CardDays = { closingDay?: number | null; dueDay?: number | null };

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Dia entre 1 e 31 válido? */
export function validCardDay(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 31;
}

/**
 * Vencimento da fatura em que uma compra cai. A fatura fecha no `closingDay`: compra feita até esse dia entra na fatura do mês, depois
 * dele entra na seguinte. A fatura vence no `dueDay`: se esse dia é maior que o do fechamento, vence no mesmo mês em que fecha (fecha dia
 * 5, vence dia 15); senão vence no mês seguinte (fecha dia 25, vence dia 5). Sem o dia de vencimento do cartão, usa o padrão antigo
 * (mesmo dia do mês seguinte). Sem o de fechamento, vence no próximo `dueDay` depois da compra.
 */
export function cardFirstDue(purchaseDay: string, card: CardDays | undefined | null): string {
  if (!card || !validCardDay(card.dueDay)) return defaultCardDueDay(purchaseDay);
  const [year, month, day] = purchaseDay.split("-").map(Number);
  const dueDay = card.dueDay;
  let monthOffset: number;
  if (validCardDay(card.closingDay)) {
    const closing = Math.min(card.closingDay, daysInMonth(year, month));
    monthOffset = (day > closing ? 1 : 0) + (dueDay <= card.closingDay ? 1 : 0);
  } else {
    monthOffset = dueDay > day ? 0 : 1;
  }
  const index = year * 12 + (month - 1) + monthOffset;
  const dueYear = Math.floor(index / 12);
  const dueMonth = (index % 12) + 1;
  return `${dueYear}-${String(dueMonth).padStart(2, "0")}-${String(Math.min(dueDay, daysInMonth(dueYear, dueMonth))).padStart(2, "0")}`;
}
