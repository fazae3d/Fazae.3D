import type { Product } from "@/lib/types";

/** Categoria "lixeira" para produtos recém-cadastrados que ainda não foram classificados: não aparece no menu, nas listas nem no sitemap. */
export const UNCATEGORIZED_SLUG = "sem-categoria";

/** O que o cliente pode ver e comprar: tudo, menos os rascunhos (produtos ocultos). */
export function isPubliclyVisible(product: Pick<Product, "hidden">) {
  return !product.hidden;
}

export function publicProducts<T extends Pick<Product, "hidden">>(products: T[]): T[] {
  return products.filter(isPubliclyVisible);
}

/**
 * Categorias que o cliente vê. Com a lista de categorias que têm produto visível, some também a categoria só com rascunhos
 * (assim uma categoria nova, montada com produtos ocultos, não aparece vazia no menu da loja).
 */
export function publicCategories<T extends { slug: string }>(categories: T[], withVisibleProducts?: Iterable<string>): T[] {
  const allowed = withVisibleProducts ? new Set(withVisibleProducts) : null;
  return categories.filter((c) => c.slug !== UNCATEGORIZED_SLUG && (!allowed || allowed.has(c.slug)));
}

/** Categorias que têm ao menos um produto visível. */
export function categoriesWithVisibleProducts(products: Pick<Product, "hidden" | "categorySlug">[]): string[] {
  return publicProducts(products).map((p) => p.categorySlug);
}
