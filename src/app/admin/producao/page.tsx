import { requireAdminPage } from "@/lib/admin-page-guard";
import { getAllOrders } from "@/server/repositories/order-repository";
import { getAllProductionItems } from "@/server/repositories/production-item-repository";
import { getAllProducts } from "@/server/repositories/product-repository";
import { withReadFallback } from "@/lib/db-fallback";
import { db } from "@/server/db";
import { getStoreRules } from "@/server/store-rules";
import { STAGE_NOTICES } from "@/lib/stage-notices";
import { fallbackOrders, fallbackProducts } from "@/server/demo-fallback";
import { ProductionBoard, type ProductionCard } from "@/components/admin/production-board";
import { MobileCollapse } from "@/components/admin/mobile-collapse";
import { ProductionItemForm } from "@/components/admin/production-item-form";

export default async function AdminProductionPage() {
  await requireAdminPage();
  const [orders, productionItems, products] = await Promise.all([
    withReadFallback(() => getAllOrders(), fallbackOrders),
    withReadFallback(() => getAllProductionItems(), []),
    withReadFallback(() => getAllProducts(), fallbackProducts),
  ]);

  const rules = await getStoreRules();
  const orderCards: ProductionCard[] = orders
    .filter((order) => order.status !== "Cancelado" && order.productionStage && order.productionStage !== "nao_aplicavel")
    .map((order) => ({ kind: "order", id: order.id, order }));
  const itemCards: ProductionCard[] = productionItems.map((item) => ({ kind: "item", id: item.id, item }));
  const cards = [...orderCards, ...itemCards];
  // Só o que ainda está andando: na fila ou em produção (finalizados e entregues não contam).
  const active = cards.filter((c) => (c.kind === "order" ? c.order.productionStage === "inicio" || c.order.productionStage === "em_producao" : c.item.stage !== "finalizado")).length;

  // Avisos de etapa que já saíram, como "pedido:evento" (cada aviso sai uma vez por pedido e etapa).
  const noticed = await withReadFallback(
    () => db.waMessage.findMany({ where: { ref: { in: orderCards.flatMap((c) => [...STAGE_NOTICES.map((n) => `pedido:${c.id}:${n.event}`), `pedido:${c.id}:avaliacao`]) } }, select: { ref: true } }),
    [],
  );
  const noticeSent = noticed.map((m) => (m.ref ?? "").split(":").slice(1).join(":")).filter(Boolean);

  return (
    <div>
      <div className="mb-8">
        <h1 className="font-display text-2xl sm:text-3xl">Produção</h1>
        <p className="mt-1 text-sm text-graphite">
          {active} pedido(s)/item(ns) em produção ou aguardando início
        </p>
      </div>

      <div className="mb-6">
        <MobileCollapse title="Registrar item de produção (peça sem pedido)">
          <ProductionItemForm products={products.map((p) => ({ slug: p.slug, name: p.name }))} />
        </MobileCollapse>
      </div>

      <ProductionBoard
        cards={cards}
        deadlineRules={{ days: rules.production.deadlineBusinessDays, alertDays: rules.production.alertBusinessDays }}
        noticeSent={noticeSent}
        products={products.map((p) => ({ slug: p.slug, price: p.price, materials: p.materials }))}
      />
    </div>
  );
}
