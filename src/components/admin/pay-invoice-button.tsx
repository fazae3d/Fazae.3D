"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { payInvoiceAction } from "@/app/admin/financas/actions";
import { useToast } from "@/components/admin/toast";
import { formatPrice } from "@/lib/format";

const SMALL_INPUT = "border border-mist bg-transparent px-2 py-1 text-xs outline-none focus:border-petrol";

/** Marca de uma vez todas as parcelas de uma fatura (um cartão em um mês) como pagas, no dia escolhido (hoje por padrão). */
export function PayInvoiceButton({ items, total, today }: { items: { id: string; number: number }[]; total: number; today: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [choosing, setChoosing] = useState(false);
  const [day, setDay] = useState(today);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setPending(true);
    setError(null);
    const result = await payInvoiceAction(items, day);
    setPending(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setChoosing(false);
    toast(`Fatura de ${formatPrice(total)} marcada como paga`);
    router.refresh();
  };

  if (!choosing) {
    return (
      <button type="button" onClick={() => setChoosing(true)} className="rounded-lg border border-petrol px-3 py-1.5 text-xs font-medium text-petrol transition-colors hover:bg-petrol hover:text-paper">
        Pagar fatura
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <label className="text-[11px] text-graphite">
        Paga em <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className={SMALL_INPUT} />
      </label>
      <button type="button" onClick={confirm} disabled={pending || !day} className="rounded-lg bg-petrol px-3 py-1.5 text-xs font-semibold disabled:opacity-60">
        {pending ? "Salvando..." : `Confirmar ${formatPrice(total)}`}
      </button>
      <button type="button" onClick={() => setChoosing(false)} disabled={pending} className="text-xs text-graphite hover:text-ink">
        Cancelar
      </button>
      {error ? <span className="basis-full text-right text-[11px] text-red-600">{error}</span> : null}
    </span>
  );
}
