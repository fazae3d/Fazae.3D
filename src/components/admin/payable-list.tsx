import { InstallmentPayButton } from "@/components/admin/installment-pay-button";
import { Badge, formatDay } from "@/components/admin/finance-ui";
import { expenseCategoryLabel } from "@/lib/finance-categories";
import { formatPrice } from "@/lib/format";
import { paymentMethodLabel, type PayableRow } from "@/lib/installments";
import { payableStatus } from "@/lib/payables";

const STATUS_BADGE = {
  paga: { tone: "success", label: "Paga" },
  atrasada: { tone: "danger", label: "Atrasada" },
  hoje: { tone: "warning", label: "Vence hoje" },
  aberta: { tone: "neutral", label: "Em aberto" },
} as const;

function metaLine(row: PayableRow, today: string, names: Record<string, string>) {
  const parts: string[] = [];
  if (row.simple) parts.push(`Pago em ${formatDay(row.day)}`);
  else if (row.paid) parts.push(row.paidOn ? `Paga em ${formatDay(row.paidOn)}${row.paidOn < row.day ? " (antecipada)" : ""}` : row.paidBefore ? "Paga (a parcela seguinte já foi paga)" : `Venceu em ${formatDay(row.day)}`);
  else parts.push(`${row.day < today ? "Venceu" : "Vence"} ${formatDay(row.day)}`);
  parts.push(expenseCategoryLabel(row, names));
  const method = paymentMethodLabel(row.paymentMethod);
  if (method) parts.push(`${method}${row.cardName ? ` ${row.cardName}` : ""}`);
  else if (row.cardName) parts.push(row.cardName);
  return parts.join(" · ");
}

/**
 * Lista de contas: uma linha por conta, parcela ou fatura, com o estado (paga, atrasada, vence hoje, em aberto) e o botão de marcar
 * como paga escolhendo o dia em que saiu o dinheiro. Gasto simples (Pix, dinheiro, débito) já nasce pago e não tem botão.
 */
export function PayableList({ rows, today, categoryNames = {} }: { rows: PayableRow[]; today: string; categoryNames?: Record<string, string> }) {
  return (
    <ul className="divide-y divide-mist border-y border-mist text-sm">
      {rows.map((row) => {
        const status = STATUS_BADGE[payableStatus(row, today)];
        return (
          <li key={`${row.expenseId}-${row.number}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1">
              <p className={`truncate ${row.paid ? "text-graphite" : "text-ink"}`}>
                {row.description}
                {row.of > 1 ? ` (${row.number}/${row.of})` : ""}
              </p>
              <p className="text-xs text-graphite">{metaLine(row, today, categoryNames)}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
              <Badge tone={status.tone}>{status.label}</Badge>
              <span className={`min-w-[84px] text-right font-medium ${row.paid ? "text-graphite" : row.overdue ? "text-red-500" : ""}`}>{formatPrice(row.amount)}</span>
              {!row.simple && (!row.paid || row.paidOn) ? <InstallmentPayButton expenseId={row.expenseId} number={row.number} paid={Boolean(row.paidOn)} today={today} /> : <span className="hidden w-24 sm:block" />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
