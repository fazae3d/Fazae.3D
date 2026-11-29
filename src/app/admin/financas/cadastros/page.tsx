import { requireAdminPage } from "@/lib/admin-page-guard";
import Link from "next/link";
import { FilterChip, Note, Section } from "@/components/admin/finance-ui";
import { FinanceCardManager } from "@/components/admin/finance-card-manager";
import { FinanceCategoryManager } from "@/components/admin/finance-category-manager";
import { loadFinanceData } from "@/server/finance-data";

const VIEWS = [
  { key: "cartoes", label: "Cartões" },
  { key: "categorias", label: "Categorias de gasto" },
] as const;

type View = (typeof VIEWS)[number]["key"];

/** Cadastros de Finanças: os cartões (com fechamento e vencimento) e as categorias de gasto, tudo editável pelo painel. */
export default async function FinanceRegistersPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  await requireAdminPage();
  const { ver } = await searchParams;
  const view: View = VIEWS.some((v) => v.key === ver) ? (ver as View) : "cartoes";
  const d = await loadFinanceData();

  return (
    <div>
      <h1 className="font-display mb-2 text-2xl sm:text-3xl">Cadastros</h1>
      <p className="mb-6 max-w-2xl text-sm text-graphite">As listas que as outras abas usam: cartões e categorias de gasto. Tudo editável, sem precisar de ninguém para mexer no sistema.</p>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Cadastros">
        {VIEWS.map((v) => (
          <FilterChip key={v.key} href={`/admin/financas/cadastros?ver=${v.key}`} active={view === v.key} label={v.label} count={v.key === "cartoes" ? d.cards.length : d.categories.length} />
        ))}
      </nav>

      {view === "cartoes" ? (
        <Section title="Cartões de crédito" hint="Com o dia de fechamento e de vencimento, cada compra no cartão já vence na data certa e a fatura de cada cartão fecha direito em A pagar.">
          <FinanceCardManager cards={d.cards} today={d.today} />
        </Section>
      ) : (
        <Section title="Categorias de gasto" hint="Aparecem ao lançar uma despesa e no Resultado, que mostra quanto foi para cada uma.">
          <FinanceCategoryManager categories={d.categories} />
        </Section>
      )}

      <Note>
        Outras regras financeiras, como o aviso de vencimento próximo, o prazo para pedido parado, o limite do MEI e a mensagem de cobrança, ficam em{" "}
        <Link href="/admin/configuracoes/regras" className="text-petrol hover:underline">
          Configurações, Regras da loja
        </Link>
        , na seção Finanças.
      </Note>
    </div>
  );
}
