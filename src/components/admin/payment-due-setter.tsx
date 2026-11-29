"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setOrderPaymentDueAction } from "@/app/admin/financas/cadastros/actions";

const SMALL_INPUT = "border border-mist bg-transparent px-2 py-1 text-xs outline-none focus:border-petrol";

const dayText = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** Combina com o cliente o dia em que o saldo do pedido vai ser pago. Com a data combinada, o pedido só fica "parado" depois dela. */
export function PaymentDueSetter({ orderId, value, today }: { orderId: string; value?: string; today: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(value ?? today);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (next: string | null) => {
    setPending(true);
    setError(null);
    const result = await setOrderPaymentDueAction(orderId, next);
    setPending(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setEditing(false);
    router.refresh();
  };

  if (editing) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-[11px] text-graphite">
        <label>
          Paga em <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={SMALL_INPUT} />
        </label>
        <button type="button" onClick={() => run(day)} disabled={pending || !day} className="label-caps text-[11px] text-petrol hover:underline disabled:opacity-60">
          {pending ? "Salvando..." : "Salvar"}
        </button>
        {value ? (
          <button type="button" onClick={() => run(null)} disabled={pending} className="label-caps text-[11px] text-graphite hover:text-red-600">
            Limpar data
          </button>
        ) : null}
        <button type="button" onClick={() => setEditing(false)} disabled={pending} className="label-caps text-[11px] text-graphite hover:text-ink">
          Cancelar
        </button>
        {error ? <span className="basis-full text-red-600">{error}</span> : null}
      </span>
    );
  }

  return (
    <button type="button" onClick={() => setEditing(true)} className="text-[11px] text-petrol hover:underline">
      {value ? `Combinado para ${dayText(value)} (alterar)` : "Combinar data de pagamento"}
    </button>
  );
}
