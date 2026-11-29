"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setExpenseCardAction } from "@/app/admin/financas/cadastros/actions";
import { Select } from "@/components/select";
import { useToast } from "@/components/admin/toast";
import { formatPrice } from "@/lib/format";

export type UnnamedPurchase = { id: string; description: string; total: number; installments: number; purchaseDay: string };

function Row({ purchase, cards }: { purchase: UnnamedPurchase; cards: string[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [card, setCard] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setPending(true);
    setError(null);
    const result = await setExpenseCardAction(purchase.id, card);
    setPending(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    toast(`${purchase.description}: cartão ${card}`);
    router.refresh();
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate">{purchase.description}</p>
        <p className="text-xs text-graphite">
          {formatPrice(purchase.total)}
          {purchase.installments > 1 ? ` em ${purchase.installments}x` : ""} · comprado em {purchase.purchaseDay.slice(8, 10)}/{purchase.purchaseDay.slice(5, 7)}/{purchase.purchaseDay.slice(0, 4)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <div className="w-44">
          <Select value={card} onChange={setCard} placeholder="Escolha o cartão" options={cards.map((name) => ({ value: name, label: name }))} />
        </div>
        <button type="button" onClick={save} disabled={pending || !card} className="label-caps text-[11px] text-petrol hover:underline disabled:opacity-40">
          {pending ? "Salvando..." : "Salvar"}
        </button>
      </div>
      {error ? <p className="basis-full text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

/** Compras no cartão sem o nome do cartão: o dono escolhe o cartão de cada uma e a fatura de cada cartão passa a fechar certinho. */
export function AssignCardList({ purchases, cards }: { purchases: UnnamedPurchase[]; cards: string[] }) {
  if (cards.length === 0) {
    return <p className="text-xs text-graphite">Cadastre seus cartões em Cadastros para poder escolher o cartão de cada compra.</p>;
  }
  return (
    <ul className="divide-y divide-mist border-y border-mist">
      {purchases.map((purchase) => (
        <Row key={purchase.id} purchase={purchase} cards={cards} />
      ))}
    </ul>
  );
}
