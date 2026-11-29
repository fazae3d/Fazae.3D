import { requireAdminPage } from "@/lib/admin-page-guard";
import { EmptyState } from "@/components/admin/empty-state";
import Link from "next/link";
import { getAllCategories, getAllProducts } from "@/lib/demo-data";
import { isSoldOut } from "@/lib/badges";
import { withReadFallback } from "@/lib/db-fallback";
import { fallbackCategories, fallbackProducts } from "@/server/demo-fallback";
import { matchesSearch } from "@/lib/search";
import { formatPrice } from "@/lib/format";
import { DeleteProductButton } from "@/components/admin/delete-product-button";
import { ProductFilters } from "@/components/admin/product-filters";
import { ProductThumb } from "@/components/product-thumb";
import type { Product } from "@/lib/types";

type SortKey = "name" | "price-asc" | "price-desc" | "stock-asc";

function priceOrZero(p: Product) {
  return p.price ?? 0;
}

const SORTERS: Record<SortKey, (a: Product, b: Product) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
  "price-asc": (a, b) => priceOrZero(a) - priceOrZero(b),
  "price-desc": (a, b) => priceOrZero(b) - priceOrZero(a),
  "stock-asc": (a, b) => a.stock - b.stock,
};

const SORT_LABELS: Record<SortKey, string> = {
  name: "Nome (A-Z)",
  "price-asc": "Preço (menor)",
  "price-desc": "Preço (maior)",
  "stock-asc": "Estoque (menor)",
};

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; status?: string; sort?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const categoryFilter = params.category ?? "";
  const statusFilter = params.status ?? "";
  const sort: SortKey =
    params.sort === "price-asc" || params.sort === "price-desc" || params.sort === "stock-asc"
      ? params.sort
      : "name";

  const categories = await withReadFallback(() => getAllCategories(), fallbackCategories);

  const allProducts = await withReadFallback(() => getAllProducts(), fallbackProducts);
  const products = allProducts
    .filter((p) => !query || matchesSearch(p, query))
    .filter((p) => !categoryFilter || p.categorySlug === categoryFilter)
    .filter((p) => {
      if (!statusFilter) return true;
      if (statusFilter === "oculto") return Boolean(p.hidden);
      // "Ativo" e "Esgotado" falam só do que está à venda; rascunhos têm o próprio filtro.
      if (p.hidden) return false;
      return statusFilter === "esgotado" ? isSoldOut(p) : !isSoldOut(p);
    })
    .sort(SORTERS[sort]);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl">Produtos</h1>
        <Link
          href="/admin/produtos/novo"
          className="label-caps border border-ink px-5 py-3 text-xs transition-colors hover:bg-ink hover:text-paper"
        >
          Novo produto
        </Link>
      </div>

      <ProductFilters
        initial={{ q: query, category: categoryFilter, status: statusFilter, sort }}
        defaultSort="name"
        categoryOptions={[{ value: "", label: "Todas as categorias" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
        statusOptions={[
          { value: "", label: "Todos os status" },
          { value: "ativo", label: "Ativo" },
          { value: "esgotado", label: "Esgotado" },
          { value: "oculto", label: "Oculto (rascunho)" },
        ]}
        sortOptions={(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({ value: key, label: SORT_LABELS[key] }))}
      />

      <p className="mb-4 text-sm text-graphite">{products.length} produto(s) encontrado(s)</p>

      {products.length === 0 ? (
        <EmptyState icon="search" title="Nenhum produto encontrado" description="Tente outros filtros ou cadastre um produto novo." action={{ href: "/admin/produtos/novo", label: "Novo produto" }} />
      ) : (
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist bg-mist/30">
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Produto</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Categoria</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Preço</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Estoque</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Status</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {products.map((product) => (
                <tr key={product.slug}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-10 shrink-0 overflow-hidden bg-mist/40">
                        <ProductThumb product={product} className="h-full w-full" />
                      </div>
                      <Link href={`/admin/produtos/${product.slug}`} className="hover:text-petrol">
                        {product.name}
                      </Link>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-graphite">{product.categoryName}</td>
                  <td className="px-4 py-3">{product.price !== undefined ? formatPrice(product.price) : "Sob consulta"}</td>
                  <td className="px-4 py-3">{product.stock}</td>
                  <td className="px-4 py-3">
                    {product.hidden ? (
                      <span className="label-caps border border-sand/60 px-2 py-0.5 text-[10px] text-sand">Oculto (rascunho)</span>
                    ) : isSoldOut(product) ? (
                      <span className="label-caps text-[10px] text-graphite">Esgotado</span>
                    ) : (
                      <span className="label-caps text-[10px] text-petrol">Ativo</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/admin/produtos/${product.slug}`}
                        className="label-caps text-[11px] text-graphite hover:text-petrol"
                      >
                        Editar
                      </Link>
                      <DeleteProductButton slug={product.slug} categorySlug={product.categorySlug} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
