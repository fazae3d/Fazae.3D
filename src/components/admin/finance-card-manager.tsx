"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCardAction, deleteCardAction, updateCardAction } from "@/app/admin/financas/cadastros/actions";
import { useToast } from "@/components/admin/toast";
import { cardFirstDue } from "@/lib/card-billing";
import type { FinanceCard } from "@/server/repositories/finance-card-repository";

const INPUT = "border border-mist bg-transparent px-3 py-2 text-sm outline-none focus:border-petrol";
const LABEL = "label-caps text-[11px] text-graphite";

const dayText = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const toDay = (text: string) => (text.trim() === "" ? undefined : Number(text));

/** Mostra, com os dias digitados, quando venceria uma compra feita hoje: ajuda a conferir se o cadastro está certo. */
function Preview({ closing, due, today }: { closing: string; due: string; today: string }) {
  const dueDay = toDay(due);
  if (!dueDay || dueDay < 1 || dueDay > 31) return <p className="text-[11px] text-graphite">Informe o dia de vencimento para ver um exemplo.</p>;
  return (
    <p className="text-[11px] text-graphite">
      Exemplo: uma compra feita hoje ({dayText(today).slice(0, 5)}) cairia na fatura que vence em <strong className="text-ink">{dayText(cardFirstDue(today, { closingDay: toDay(closing), dueDay }))}</strong>.
    </p>
  );
}

function CardRow({ card, today }: { card: FinanceCard; today: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(card.name);
  const [closing, setClosing] = useState(card.closingDay ? String(card.closingDay) : "");
  const [due, setDue] = useState(card.dueDay ? String(card.dueDay) : "");
  const [active, setActive] = useState(card.active);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = name.trim() !== card.name || closing !== (card.closingDay ? String(card.closingDay) : "") || due !== (card.dueDay ? String(card.dueDay) : "") || active !== card.active;

  const run = async (action: () => Promise<{ success: boolean; error?: string }>, done: string) => {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (!result.success) {
      setError(result.error ?? "Não foi possível salvar.");
      return;
    }
    toast(done);
    router.refresh();
  };

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[160px] flex-1 flex-col gap-1.5">
          <label className={LABEL} htmlFor={`card-name-${card.id}`}>
            Cartão
          </label>
          <input id={`card-name-${card.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={INPUT} />
        </div>
        <div className="flex w-32 flex-col gap-1.5">
          <label className={LABEL} htmlFor={`card-close-${card.id}`}>
            Fecha no dia
          </label>
          <input id={`card-close-${card.id}`} type="number" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} className={INPUT} />
        </div>
        <div className="flex w-32 flex-col gap-1.5">
          <label className={LABEL} htmlFor={`card-due-${card.id}`}>
            Vence no dia
          </label>
          <input id={`card-due-${card.id}`} type="number" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} className={INPUT} />
        </div>
        <label className="flex items-center gap-2 pb-2 text-xs text-graphite">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Em uso
        </label>
        <div className="flex items-center gap-3 pb-1.5">
          <button
            type="button"
            disabled={!dirty || pending || name.trim().length < 2}
            onClick={() => run(() => updateCardAction(card.id, { name, closingDay: toDay(closing), dueDay: toDay(due), active }), "Cartão salvo")}
            className="label-caps text-[11px] text-petrol hover:underline disabled:opacity-40"
          >
            Salvar
          </button>
          <button type="button" disabled={pending} onClick={() => run(() => deleteCardAction(card.id), "Cartão apagado")} className="label-caps text-[11px] text-graphite hover:text-red-600 disabled:opacity-40">
            Apagar
          </button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-graphite">{card.usage > 0 ? `${card.usage} compra(s) lançada(s) neste cartão.` : "Nenhuma compra lançada neste cartão ainda."}</p>
      <Preview closing={closing} due={due} today={today} />
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

/** Cartões da loja, com o dia em que a fatura fecha e o dia em que vence: com isso, cada compra no cartão já vence na data certa. */
export function FinanceCardManager({ cards, today }: { cards: FinanceCard[]; today: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [closing, setClosing] = useState("");
  const [due, setDue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setPending(true);
    setError(null);
    const result = await createCardAction({ name, closingDay: toDay(closing), dueDay: toDay(due) });
    setPending(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setName("");
    setClosing("");
    setDue("");
    toast("Cartão cadastrado");
    router.refresh();
  };

  return (
    <div>
      <div className="mb-6 border border-mist p-4">
        <p className="label-caps mb-3 text-[11px] text-graphite">Novo cartão</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[180px] flex-1 flex-col gap-1.5">
            <label className={LABEL} htmlFor="new-card-name">
              Nome do cartão
            </label>
            <input id="new-card-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ex: Nubank" className={INPUT} />
          </div>
          <div className="flex w-32 flex-col gap-1.5">
            <label className={LABEL} htmlFor="new-card-close">
              Fecha no dia
            </label>
            <input id="new-card-close" type="number" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} className={INPUT} />
          </div>
          <div className="flex w-32 flex-col gap-1.5">
            <label className={LABEL} htmlFor="new-card-due">
              Vence no dia
            </label>
            <input id="new-card-due" type="number" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} className={INPUT} />
          </div>
          <button type="button" onClick={add} disabled={pending || name.trim().length < 2} className="label-caps border border-ink px-5 py-2.5 text-xs transition-colors hover:bg-ink hover:text-paper disabled:opacity-60">
            {pending ? "Salvando..." : "Cadastrar cartão"}
          </button>
        </div>
        <div className="mt-2">
          <Preview closing={closing} due={due} today={today} />
        </div>
        {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
        <p className="mt-3 text-xs text-graphite">
          Compra feita até o dia do fechamento entra na fatura do mês; depois dele, entra na fatura seguinte. Os dias aparecem na fatura do cartão (no app do banco). Sem esses dias, a compra vence no mesmo dia do mês seguinte.
        </p>
      </div>

      {cards.length === 0 ? (
        <p className="text-sm text-graphite">Nenhum cartão cadastrado ainda.</p>
      ) : (
        <ul className="divide-y divide-mist border-y border-mist">
          {cards.map((card) => (
            <CardRow key={`${card.id}-${card.name}-${card.closingDay}-${card.dueDay}-${card.active}`} card={card} today={today} />
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-graphite">Mudar o nome de um cartão acompanha as compras já lançadas nele. Apagar o cartão não apaga as compras.</p>
    </div>
  );
}
