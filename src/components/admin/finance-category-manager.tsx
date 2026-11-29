"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCategoryAction, deleteCategoryAction, updateCategoryAction } from "@/app/admin/financas/cadastros/actions";
import { Select } from "@/components/select";
import { useToast } from "@/components/admin/toast";
import { BUCKET_OPTIONS } from "@/lib/finance-categories";
import type { FinanceCategory } from "@/server/repositories/finance-category-repository";
import type { ExpenseCategory } from "@/server/types";

const INPUT = "border border-mist bg-transparent px-3 py-2 text-sm outline-none focus:border-petrol";
const LABEL = "label-caps text-[11px] text-graphite";

function CategoryRow({ category }: { category: FinanceCategory }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(category.name);
  const [bucket, setBucket] = useState<ExpenseCategory>(category.bucket);
  const [active, setActive] = useState(category.active);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = name.trim() !== category.name || bucket !== category.bucket || active !== category.active;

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
        <div className="flex min-w-[180px] flex-1 flex-col gap-1.5">
          <label className={LABEL} htmlFor={`cat-name-${category.id}`}>
            Nome
          </label>
          <input id={`cat-name-${category.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={INPUT} />
        </div>
        <div className="flex min-w-[220px] flex-col gap-1.5">
          <span className={LABEL}>Entra no resultado como</span>
          <Select value={bucket} onChange={(v) => setBucket(v as ExpenseCategory)} options={BUCKET_OPTIONS} />
        </div>
        <label className="flex items-center gap-2 pb-2 text-xs text-graphite">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Ativa
        </label>
        <div className="flex items-center gap-3 pb-1.5">
          <button
            type="button"
            disabled={!dirty || pending || name.trim().length < 2}
            onClick={() => run(() => updateCategoryAction(category.id, { name, bucket, active }), "Categoria salva")}
            className="label-caps text-[11px] text-petrol hover:underline disabled:opacity-40"
          >
            Salvar
          </button>
          <button
            type="button"
            disabled={pending || category.usage > 0}
            title={category.usage > 0 ? "Tem gastos lançados: desative em vez de apagar." : "Apagar categoria"}
            onClick={() => run(() => deleteCategoryAction(category.id), "Categoria apagada")}
            className="label-caps text-[11px] text-graphite hover:text-red-600 disabled:opacity-40 disabled:hover:text-graphite"
          >
            Apagar
          </button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-graphite">{category.usage > 0 ? `${category.usage} gasto(s) usam esta categoria.` : "Nenhum gasto usa esta categoria ainda."}</p>
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

/** Categorias de gasto: o dono cria, renomeia, escolhe em qual grupo do resultado entram e desativa as que não usa mais. */
export function FinanceCategoryManager({ categories }: { categories: FinanceCategory[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [bucket, setBucket] = useState<ExpenseCategory>("operacional");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setPending(true);
    setError(null);
    const result = await createCategoryAction({ name, bucket });
    setPending(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setName("");
    toast("Categoria criada");
    router.refresh();
  };

  return (
    <div>
      <div className="mb-6 border border-mist p-4">
        <p className="label-caps mb-3 text-[11px] text-graphite">Nova categoria</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[200px] flex-1 flex-col gap-1.5">
            <label className={LABEL} htmlFor="new-cat-name">
              Nome
            </label>
            <input id="new-cat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ex: Aluguel" className={INPUT} />
          </div>
          <div className="flex min-w-[220px] flex-col gap-1.5">
            <span className={LABEL}>Entra no resultado como</span>
            <Select value={bucket} onChange={(v) => setBucket(v as ExpenseCategory)} options={BUCKET_OPTIONS} />
          </div>
          <button type="button" onClick={add} disabled={pending || name.trim().length < 2} className="label-caps border border-ink px-5 py-2.5 text-xs transition-colors hover:bg-ink hover:text-paper disabled:opacity-60">
            {pending ? "Salvando..." : "Criar categoria"}
          </button>
        </div>
        {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
        <p className="mt-3 text-xs text-graphite">
          O grupo decide a conta do resultado: <strong className="text-ink">custo do produto</strong> (material e embalagem) desconta da receita para dar o lucro bruto,{" "}
          <strong className="text-ink">despesa operacional</strong> desconta do lucro bruto, e <strong className="text-ink">equipamento</strong> é investimento e fica fora do lucro.
        </p>
      </div>

      <ul className="divide-y divide-mist border-y border-mist">
        {categories.map((category) => (
          <CategoryRow key={`${category.id}-${category.name}-${category.bucket}-${category.active}`} category={category} />
        ))}
      </ul>
      <p className="mt-2 text-xs text-graphite">Mudar o grupo de uma categoria move todos os gastos dela para o novo grupo no resultado. Categoria com gastos não se apaga, só se desativa.</p>
    </div>
  );
}
