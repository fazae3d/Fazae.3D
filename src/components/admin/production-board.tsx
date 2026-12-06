"use client";

import { orderBalanceDue } from "@/lib/admin-stats";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { INTERNAL_KIND_LABELS, type Order, type ProductionItem } from "@/server/types";
import type { ProductionStage } from "@/generated/prisma/client";
import { formatPrice } from "@/lib/format";
import { itemSpecs, itemSpecsInline } from "@/lib/order-item";
import {
  updateProductionAction,
  sendProductionNoticeAction,
  sendReviewRequestAction,
  updateProductionItemAction,
  deleteProductionItemAction,
  markReviewSentAction,
} from "@/app/admin/producao/actions";
import { KanbanBoard, type KanbanColumn } from "@/components/admin/kanban-board";
import { Select } from "@/components/select";
import { stageNoticeFor } from "@/lib/stage-notices";
import { addBusinessDays, deadlineStatus } from "@/lib/business-days";
import { ProductionSaleDialog, type SaleProduct } from "@/components/admin/production-sale-dialog";
import { ReadyPhotoDialog } from "@/components/admin/ready-photo-dialog";
import { PhotoViewer } from "@/components/admin/photo-viewer";
import type { ReadyPhoto } from "@/lib/ready-photos";

export type ProductionCard =
  | { kind: "order"; id: string; order: Order }
  | { kind: "item"; id: string; item: ProductionItem };

const STAGE_COLUMNS: KanbanColumn[] = [
  { key: "inicio", label: "Início" },
  { key: "em_producao", label: "Em produção" },
  { key: "finalizado", label: "Finalizado" },
];

/** Colunas do kanban: as três etapas e "Avaliação enviada" (pedido finalizado cuja pesquisa já foi enviada; não é uma etapa nova no banco). */
const BOARD_COLUMNS: KanbanColumn[] = [...STAGE_COLUMNS, { key: "avaliacao", label: "Avaliação enviada" }];

const STAGE_LABELS: Record<ProductionStage, string> = {
  nao_aplicavel: "Não aplicável",
  inicio: "Início",
  em_producao: "Em produção",
  finalizado: "Finalizado",
};

function formatDate(iso: string) {
  // Deadlines come from a date input stored as UTC midnight, formatting in the local zone shows the previous day.
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function itemsSummary(order: Order) {
  // "Suporte Cadeira x1 (PETG, Roxo), Suporte Cadeira x1 (PETG, Rosa)": o que muda de um item para outro (material, cor, escala) aparece.
  return order.items
    .map((item) => {
      const specs = itemSpecsInline(item);
      return `${item.name} x${item.quantity}${specs ? ` (${specs})` : ""}`;
    })
    .join(", ");
}

function deadlineClass(deadline: string | undefined) {
  if (!deadline) return "text-graphite";
  const diffDays = (new Date(deadline).getTime() - Date.now()) / 86_400_000;
  if (diffDays < 0) return "text-red-500";
  if (diffDays <= 3) return "text-amber-400";
  return "text-graphite";
}

function toDateInputValue(iso: string | undefined) {
  return iso ? iso.slice(0, 10) : "";
}

function cardColumn(card: ProductionCard): string {
  return card.kind === "order" ? (card.order.productionStage ?? "inicio") : card.item.stage;
}

function OrderEditForm({
  order,
  onSave,
}: {
  order: Order;
  onSave: (data: { deadline?: string | null; depositAmount?: number }) => void;
}) {
  const [deadline, setDeadline] = useState(toDateInputValue(order.productionDeadline));
  const [depositAmount, setDepositAmount] = useState(String(order.depositAmount ?? 0));
  const [pending, setPending] = useState(false);

  const handleSave = async () => {
    setPending(true);
    // O sinal só vai junto se foi alterado aqui: senão, salvar só o prazo regravaria um sinal velho por cima de um pagamento registrado em Pedidos.
    const depositChanged = (Number(depositAmount) || 0) !== (order.depositAmount ?? 0);
    await onSave({ deadline: deadline || null, ...(depositChanged ? { depositAmount: Number(depositAmount) || 0 } : {}) });
    setPending(false);
  };

  return (
    <div className="flex flex-wrap items-end gap-3 border-t border-mist pt-3">
      <div className="flex flex-col gap-1">
        <label className="label-caps text-[10px] text-graphite">Prazo</label>
        <input
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className="border border-mist bg-paper px-2.5 py-2 text-xs outline-none focus:border-petrol"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="label-caps text-[10px] text-graphite">Sinal recebido (R$)</label>
        <input
          type="number"
          min={0}
          step="0.01"
          value={depositAmount}
          onChange={(e) => setDepositAmount(e.target.value)}
          className="w-32 border border-mist bg-paper px-2.5 py-2 text-xs outline-none focus:border-petrol"
        />
      </div>
      <button
        type="button"
        onClick={handleSave}
        disabled={pending}
        className="label-caps border border-ink px-4 py-2 text-[11px] transition-colors hover:bg-ink hover:text-paper disabled:opacity-40"
      >
        {pending ? "Salvando..." : "Salvar"}
      </button>
    </div>
  );
}

function ItemEditForm({
  item,
  onSave,
  onDelete,
  onLaunchSale,
}: {
  item: ProductionItem;
  onSave: (data: { deadline?: string | null; quantity?: number; notes?: string }) => void;
  onDelete: () => void;
  onLaunchSale: () => void;
}) {
  const [deadline, setDeadline] = useState(toDateInputValue(item.deadline));
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [notes, setNotes] = useState(item.notes ?? "");
  const [pending, setPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const handleSave = async () => {
    setPending(true);
    await onSave({ deadline: deadline || null, quantity: Number(quantity) || 1, notes: notes || undefined });
    setPending(false);
  };

  return (
    <div className="flex flex-wrap items-end gap-3 border-t border-mist pt-3">
      <div className="flex flex-col gap-1">
        <label className="label-caps text-[10px] text-graphite">Prazo</label>
        <input
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className="border border-mist bg-paper px-2.5 py-2 text-xs outline-none focus:border-petrol"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="label-caps text-[10px] text-graphite">Quantidade</label>
        <input
          type="number"
          min={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className="w-24 border border-mist bg-paper px-2.5 py-2 text-xs outline-none focus:border-petrol"
        />
      </div>
      <div className="flex flex-1 min-w-[160px] flex-col gap-1">
        <label className="label-caps text-[10px] text-graphite">Notas</label>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="border border-mist bg-paper px-2.5 py-2 text-xs outline-none focus:border-petrol"
        />
      </div>
      <button
        type="button"
        onClick={handleSave}
        disabled={pending}
        className="label-caps border border-ink px-4 py-2 text-[11px] transition-colors hover:bg-ink hover:text-paper disabled:opacity-40"
      >
        {pending ? "Salvando..." : "Salvar"}
      </button>
      <button
        type="button"
        onClick={onLaunchSale}
        className="label-caps border border-petrol px-4 py-2 text-[11px] text-petrol transition-colors hover:bg-petrol hover:text-ink"
      >
        Lançar como venda
      </button>
      {confirmingDelete ? (
        <span className="flex items-center gap-2 text-[11px]">
          <span className="text-graphite">Excluir?</span>
          <button onClick={onDelete} className="label-caps text-red-600 hover:underline">
            Sim
          </button>
          <button onClick={() => setConfirmingDelete(false)} className="label-caps text-graphite hover:underline">
            Não
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmingDelete(true)}
          className="label-caps text-[11px] text-graphite hover:text-red-600"
        >
          Excluir
        </button>
      )}
    </div>
  );
}

export function ProductionBoard({
  cards: initialCards,
  products,
  noticeSent,
  deadlineRules,
  readyPhotos = {},
  readyTemplate = "",
}: {
  cards: ProductionCard[];
  products: SaleProduct[];
  noticeSent: string[];
  deadlineRules: { days: number; alertDays: number };
  /** Pedido -> endereço temporário da foto do produto pronto. */
  readyPhotos?: Record<string, ReadyPhoto[]>;
  /** Texto atual da mensagem "Pedido pronto" (Conversas, Ajustes), para a prévia no pop-up da foto. */
  readyTemplate?: string;
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initialCards);
  const [seenCards, setSeenCards] = useState(initialCards);
  // Quando o servidor entrega uma lista nova (por exemplo depois de mover o pedido em Pedidos, ou do formulário de novo item), o estado
  // local passa a refletir essa lista; fora isso ele só guarda a mudança otimista de um card que acabou de ser movido.
  if (seenCards !== initialCards) {
    setSeenCards(initialCards);
    setCards(initialCards);
  }
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [showDelivered, setShowDelivered] = useState(false);
  const [view, setView] = useState<"lista" | "kanban">("kanban");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noticed, setNoticed] = useState<string[]>(noticeSent);
  const [noticing, setNoticing] = useState<string | null>(null);
  const [seenNotice, setSeenNotice] = useState(noticeSent);
  if (seenNotice !== noticeSent) {
    setSeenNotice(noticeSent);
    setNoticed(noticeSent);
  }
  // Foto do produto pronto: as que vieram do servidor mais as anexadas agora, e o pedido com o pop-up aberto.
  const [photos, setPhotos] = useState<Record<string, ReadyPhoto[]>>(readyPhotos);
  const [seenPhotos, setSeenPhotos] = useState(readyPhotos);
  if (seenPhotos !== readyPhotos) {
    setSeenPhotos(readyPhotos);
    setPhotos(readyPhotos);
  }
  const [photoOrderId, setPhotoOrderId] = useState<string | null>(null);
  // Pedido cuja foto está ampliada na tela (clique na miniatura).
  const [viewingPhotoId, setViewingPhotoId] = useState<string | null>(null);

  /**
   * Situação do prazo de pedidos que ainda estão na fila ou em produção. Sem prazo cadastrado, usa o prazo padrão contado do dia do pedido.
   * Alerta: faltam (prazo - dia do aviso) dias úteis ou menos, por exemplo no 7º dos 10 dias úteis.
   */
  function deadlineInfo(card: ProductionCard) {
    if (card.kind !== "order") return null;
    const stage = card.order.productionStage;
    if (stage !== "inicio" && stage !== "em_producao") return null;
    const deadline = card.order.productionDeadline ?? addBusinessDays(new Date(card.order.createdAt), deadlineRules.days).toISOString();
    return deadlineStatus(deadline, new Date(), Math.max(0, deadlineRules.days - deadlineRules.alertDays));
  }

  function renderDeadlineAlert(card: ProductionCard) {
    const info = deadlineInfo(card);
    if (!info || info.level === "ok") return null;
    const text =
      info.level === "atrasado"
        ? `Atrasado há ${info.late} dia${info.late === 1 ? "" : "s"} útil${info.late === 1 ? "" : "eis"}`
        : info.remaining === 0
          ? "Prazo vence hoje"
          : `Perto do prazo: faltam ${info.remaining} dia${info.remaining === 1 ? "" : "s"} útil${info.remaining === 1 ? "" : "eis"}`;
    return (
      <span className={`label-caps self-start rounded px-2 py-1 text-[10px] ${info.level === "atrasado" ? "bg-red-500/15 text-red-500" : "bg-amber-400/15 text-amber-400"}`} title={`Prazo de produção: ${deadlineRules.days} dias úteis (alerta no ${deadlineRules.alertDays}º). Muda em Regras da loja.`}>
        {text}
      </span>
    );
  }

  const deadlineSummary = cards.reduce(
    (acc, card) => {
      const info = deadlineInfo(card);
      if (info?.level === "atrasado") acc.late += 1;
      else if (info?.level === "alerta") acc.near += 1;
      return acc;
    },
    { late: 0, near: 0 },
  );

  /** A pesquisa de avaliação já foi enviada: pelo botão Enviar pesquisa (fica registrada no Conversas) ou marcada à mão, quando foi enviada por fora. */
  function reviewSent(card: ProductionCard): boolean {
    return card.kind === "order" ? noticed.includes(`${card.order.id}:avaliacao`) || Boolean(card.order.reviewSentAt) : Boolean(card.item.reviewSentAt);
  }
  /** Marcada à mão (dá para desfazer); a enviada pelo sistema não se desfaz, porque a mensagem já saiu. */
  const reviewMarkedByHand = (card: ProductionCard) => (card.kind === "order" ? Boolean(card.order.reviewSentAt) : Boolean(card.item.reviewSentAt));

  /** Coluna do kanban: finalizado com pesquisa já enviada vai para "Avaliação enviada". */
  function columnOf(card: ProductionCard): string {
    const stage = cardColumn(card);
    return stage === "finalizado" && reviewSent(card) ? "avaliacao" : stage;
  }

  /** Botão "Enviar pesquisa" (pedido finalizado): manda o link de avaliação pelo Conversas e o card vai para "Avaliação enviada". */
  function renderReview(card: ProductionCard) {
    if (card.kind !== "order" || card.order.productionStage !== "finalizado" || card.order.internalKind) return null;
    const id = card.order.id;
    const key = `${id}:avaliacao`;
    if (noticed.includes(key) || card.order.reviewSentAt) return <span className="label-caps text-[10px] text-petrol">Pesquisa enviada</span>;
    return (
      <button
        type="button"
        disabled={noticing === key}
        title="Manda o link de avaliação pelo WhatsApp (Conversas) e move o card para Avaliação enviada. O texto se edita em Conversas, Ajustes."
        onClick={async (e) => {
          e.stopPropagation();
          setError(null);
          setNoticing(key);
          const result = await sendReviewRequestAction(id);
          setNoticing(null);
          if (!result.success) {
            setError(result.error);
            return;
          }
          setNoticed((prev) => [...prev, key]);
          if (result.warning) setError(result.warning);
        }}
        className="label-caps self-start rounded border border-petrol px-2 py-1 text-[10px] text-petrol transition-colors hover:bg-petrol hover:text-[#111] disabled:opacity-50"
      >
        {noticing === key ? "Enviando..." : "Enviar pesquisa"}
      </button>
    );
  }

  /** Botão "Avisar cliente": só para pedido que está em produção; depois de enviado vira "Cliente avisado". */
  function renderNotice(card: ProductionCard) {
    if (card.kind !== "order" || card.order.internalKind === "pessoal") return null;
    if (card.order.productionStage === "finalizado") return renderReadyPhoto(card.order);
    const notice = stageNoticeFor(card.order.productionStage);
    if (!notice) return null;
    const id = card.order.id;
    const key = `${id}:${notice.event}`;
    if (noticed.includes(key)) return <span className="label-caps text-[10px] text-petrol">Cliente avisado</span>;
    return (
      <button
        type="button"
        disabled={noticing === id}
        title="Manda esta mensagem pelo WhatsApp (Conversas). O texto se edita em Conversas, Ajustes."
        onClick={async (e) => {
          e.stopPropagation();
          setError(null);
          setNoticing(id);
          const result = await sendProductionNoticeAction(id, notice.event);
          setNoticing(null);
          if (!result.success) {
            setError(result.error);
            return;
          }
          setNoticed((prev) => [...prev, key]);
        }}
        className="label-caps self-start rounded border border-petrol px-2 py-1 text-[10px] text-petrol transition-colors hover:bg-petrol hover:text-[#111] disabled:opacity-50"
      >
        {noticing === id ? "Enviando..." : notice.button}
      </button>
    );
  }

  /**
   * Pedido finalizado: fotos do produto pronto. Sem foto, botão para anexar; com fotos, a primeira em miniatura (com "+N" das outras;
   * o clique abre o carrossel) e botão para mandar ao cliente (abre o pop-up com a prévia da mensagem). O envio é sempre por clique.
   */
  function renderReadyPhoto(order: Order) {
    const list = photos[order.id] ?? [];
    const photo = list[0]?.url;
    const sent = noticed.includes(`${order.id}:pronto`);
    const open = (e: React.MouseEvent) => {
      e.stopPropagation();
      setError(null);
      setPhotoOrderId(order.id);
    };
    return (
      <div className="flex flex-col gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        {photo ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewingPhotoId(order.id);
            }}
            className="relative self-start cursor-zoom-in"
            title="Clique para ampliar"
            aria-label={list.length > 1 ? `Ver as ${list.length} fotos do produto pronto` : "Ampliar a foto do produto pronto"}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="Foto do produto pronto" className="h-16 w-16 rounded border border-mist object-cover" />
            {list.length > 1 ? (
              <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">+{list.length - 1}</span>
            ) : null}
          </button>
        ) : null}
        {sent ? (
          <span className="label-caps text-[10px] text-petrol">Cliente avisado: produto pronto</span>
        ) : (
          <button
            type="button"
            onClick={open}
            className="label-caps self-start rounded border border-petrol px-2 py-1 text-[10px] text-petrol transition-colors hover:bg-petrol hover:text-[#111]"
          >
            {photo ? "Enviar produto pronto" : "Anexar foto do produto pronto"}
          </button>
        )}
      </div>
    );
  }

  const applyLocalStage = (id: string, stage: ProductionStage) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        return card.kind === "order"
          ? { ...card, order: { ...card.order, productionStage: stage } }
          : { ...card, item: { ...card.item, stage } };
      }),
    );
  };

  const handleOrderSave = async (
    orderId: string,
    data: { stage?: ProductionStage; deadline?: string | null; depositAmount?: number },
  ) => {
    setError(null);
    const before = cards.find((c) => c.id === orderId);
    const previousStage = before?.kind === "order" ? (before.order.productionStage ?? "inicio") : undefined;
    if (data.stage) applyLocalStage(orderId, data.stage);
    const result = await updateProductionAction(orderId, data);
    if (!result.success) {
      // O servidor recusou: o card volta para a coluna onde estava, senão a tela mostraria uma etapa que não foi salva.
      if (data.stage && previousStage) applyLocalStage(orderId, previousStage);
      setError(result.error);
      return;
    }
    // Acabou de ir para Finalizado: pede a foto do produto pronto (dá para pular e anexar depois pelo botão do cartão).
    if (data.stage === "finalizado" && previousStage !== "finalizado") setPhotoOrderId(orderId);
    // A etapa nova pode ter mudado o status do pedido: atualiza a tela com o que o servidor guardou.
    if (data.stage) router.refresh();
  };

  const handleItemSave = async (
    id: string,
    data: { stage?: ProductionStage; deadline?: string | null; quantity?: number; notes?: string },
  ) => {
    setError(null);
    const before = cards.find((c) => c.id === id);
    const previousStage = before?.kind === "item" ? before.item.stage : undefined;
    if (data.stage) applyLocalStage(id, data.stage);
    const result = await updateProductionItemAction(id, data);
    if (!result.success) {
      if (data.stage && previousStage) applyLocalStage(id, previousStage);
      setError(result.error);
    }
  };

  const handleItemDelete = async (id: string) => {
    setError(null);
    const result = await deleteProductionItemAction(id);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setCards((prev) => prev.filter((card) => card.id !== id));
  };

  const applyLocalReview = (id: string, sent: boolean) => {
    const at = sent ? new Date().toISOString() : undefined;
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        return card.kind === "order" ? { ...card, order: { ...card.order, reviewSentAt: at } } : { ...card, item: { ...card.item, reviewSentAt: at } };
      }),
    );
  };

  /** Marca (ou desfaz) a avaliação como enviada por fora. O card muda de coluna na hora e volta se o servidor recusar. */
  const markReview = async (card: ProductionCard, sent: boolean) => {
    setError(null);
    applyLocalReview(card.id, sent);
    const result = await markReviewSentAction(card.kind, card.id, sent);
    if (!result.success) {
      applyLocalReview(card.id, !sent);
      setError(result.error);
    }
  };

  const handleMove = (id: string, newColumnKey: string) => {
    const card = cards.find((c) => c.id === id);
    if (!card) return;
    // Para "Avaliação enviada" sem mandar nada: a pesquisa foi enviada por fora (pelo celular, por exemplo). O botão "Enviar pesquisa" do
    // pedido continua sendo o jeito de mandar pelo sistema.
    if (newColumnKey === "avaliacao") {
      if (columnOf(card) !== "finalizado") {
        setError("Só um cartão finalizado pode ir para Avaliação enviada.");
        return;
      }
      void markReview(card, true);
      return;
    }
    if (columnOf(card) === "avaliacao" && newColumnKey === "finalizado") {
      if (!reviewMarkedByHand(card)) {
        setError("Essa pesquisa foi enviada pelo sistema (está no Conversas), então o card fica em Avaliação enviada.");
        return;
      }
      void markReview(card, false);
      return;
    }
    if (card.kind === "order") {
      void handleOrderSave(card.order.id, { stage: newColumnKey as ProductionStage });
    } else {
      void handleItemSave(card.item.id, { stage: newColumnKey as ProductionStage });
    }
  };

  function renderEditForm(card: ProductionCard) {
    if (card.kind === "order") {
      return <OrderEditForm order={card.order} onSave={(data) => handleOrderSave(card.order.id, data)} />;
    }
    return (
      <ItemEditForm
        item={card.item}
        onSave={(data) => handleItemSave(card.item.id, data)}
        onDelete={() => handleItemDelete(card.item.id)}
        onLaunchSale={() => setSellingId(card.item.id)}
      />
    );
  }

  function renderCardContent(card: ProductionCard) {
    if (card.kind === "order") {
      const order = card.order;
      return (
        <div className="flex flex-col gap-2">
          <p className="text-ink">{order.customerName ?? order.userEmail ?? "Não identificado"}</p>
          {order.internalKind ? <p className="label-caps text-[10px] text-amber-600">{INTERNAL_KIND_LABELS[order.internalKind]}</p> : null}
          <ul className="flex flex-col gap-1.5">
            {order.items.map((item, index) => {
              const specs = itemSpecs(item, { category: false });
              return (
                <li key={`${item.productSlug}-${index}`}>
                  <span className="text-ink">
                    {item.name} <span className="text-graphite">x{item.quantity}</span>
                  </span>
                  {specs ? <span className="block text-graphite">{specs}</span> : null}
                </li>
              );
            })}
          </ul>
          <p className={cardColumn(card) === "finalizado" ? "text-graphite" : deadlineClass(order.productionDeadline)}>
            {order.productionDeadline ? formatDate(order.productionDeadline) : "Sem prazo"}
          </p>
          {order.internalKind ? null : <p className="text-ink">{formatPrice(orderBalanceDue(order))} a receber</p>}
          {renderDeadlineAlert(card)}
          {renderNotice(card)}
          {renderReview(card)}
        </div>
      );
    }
    const item = card.item;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-ink">{item.description}</p>
        <p className="label-caps text-[10px] text-graphite">Interno · Qtd {item.quantity}</p>
        {item.notes ? <p className="text-graphite">{item.notes}</p> : null}
        <p className={cardColumn(card) === "finalizado" ? "text-graphite" : deadlineClass(item.deadline)}>{item.deadline ? formatDate(item.deadline) : "Sem prazo"}</p>
      </div>
    );
  }

  const sellingCard = cards.find((c) => c.kind === "item" && c.id === sellingId);
  const photoCard = cards.find((c) => c.kind === "order" && c.id === photoOrderId);
  // Pedido entregue já terminou o caminho: sai das colunas para elas mostrarem só o que ainda está andando (botão abaixo traz de volta).
  const isDelivered = (card: ProductionCard) => card.kind === "order" && card.order.status === "Entregue";
  const deliveredCount = cards.filter(isDelivered).length;
  const visibleCards = showDelivered ? cards : cards.filter((card) => !isDelivered(card));

  return (
    <div>
      {sellingCard && sellingCard.kind === "item" && (
        <ProductionSaleDialog
          item={sellingCard.item}
          product={products.find((p) => p.slug === sellingCard.item.productSlug)}
          onClose={() => setSellingId(null)}
          onDone={() => {
            setSellingId(null);
            setEditingId(null);
            router.refresh();
          }}
        />
      )}

      {viewingPhotoId && photos[viewingPhotoId]?.length ? (
        <PhotoViewer
          photos={photos[viewingPhotoId].map((p, i) => ({ src: p.url, downloadHref: `/api/admin/foto-pronto/${encodeURIComponent(viewingPhotoId)}?n=${i + 1}` }))}
          alt="Foto do produto pronto"
          onClose={() => setViewingPhotoId(null)}
        />
      ) : null}

      {photoCard && photoCard.kind === "order" && (
        <ReadyPhotoDialog
          key={photoCard.id}
          order={photoCard.order}
          photos={photos[photoCard.id] ?? []}
          template={readyTemplate}
          alreadySent={noticed.includes(`${photoCard.id}:pronto`)}
          onClose={() => setPhotoOrderId(null)}
          onSaved={(list) => setPhotos((prev) => ({ ...prev, [photoCard.id]: list }))}
          onSent={(warning) => {
            setNoticed((prev) => [...prev, `${photoCard.id}:pronto`]);
            setPhotoOrderId(null);
            if (warning) setError(warning);
          }}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setView("lista")}
          className={`label-caps border px-3.5 py-2 text-[11px] transition-colors ${
            view === "lista" ? "border-ink bg-ink text-paper" : "border-mist text-graphite hover:border-ink"
          }`}
        >
          Lista
        </button>
        <button
          type="button"
          onClick={() => setView("kanban")}
          className={`label-caps border px-3.5 py-2 text-[11px] transition-colors ${
            view === "kanban" ? "border-ink bg-ink text-paper" : "border-mist text-graphite hover:border-ink"
          }`}
        >
          Kanban
        </button>
        {deliveredCount > 0 ? (
          <button
            type="button"
            onClick={() => setShowDelivered((v) => !v)}
            aria-pressed={showDelivered}
            className={`label-caps border px-3.5 py-2 text-[11px] transition-colors ${showDelivered ? "border-petrol text-petrol" : "border-mist text-graphite hover:border-ink"}`}
          >
            {showDelivered ? `Esconder entregues (${deliveredCount})` : `Mostrar entregues (${deliveredCount})`}
          </button>
        ) : null}
      </div>

      {deadlineSummary.late + deadlineSummary.near > 0 ? (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm">
          {deadlineSummary.late > 0 ? <strong className="text-red-500">{deadlineSummary.late} pedido(s) atrasado(s)</strong> : null}
          {deadlineSummary.late > 0 && deadlineSummary.near > 0 ? " e " : ""}
          {deadlineSummary.near > 0 ? <strong>{deadlineSummary.near} perto do prazo</strong> : null}. Prazo de produção: {deadlineRules.days} dias úteis, com alerta a partir do {deadlineRules.alertDays}º. Os pedidos aparecem marcados abaixo.
        </div>
      ) : null}

      {error && <p className="mb-4 text-[11px] text-red-500">{error}</p>}

      {visibleCards.length === 0 ? (
        <div className="border border-mist px-6 py-16 text-center text-graphite">
          Nenhum pedido ou item em produção no momento.
        </div>
      ) : view === "lista" ? (
        <div className="overflow-x-auto border border-mist">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-mist bg-mist/30">
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Origem</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Cliente / Descrição</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Itens</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Prazo</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Saldo a receber</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Fase</th>
                <th className="label-caps px-4 py-3 text-[11px] text-graphite">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {visibleCards.map((card) => (
                <Fragment key={card.id}>
                  <tr>
                    <td className="px-4 py-3">
                      <span className="label-caps text-[10px] text-graphite">
                        {card.kind === "order" ? "Pedido" : "Interno"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {card.kind === "order"
                        ? (card.order.customerName ?? card.order.userEmail ?? "Não identificado")
                        : card.item.description}
                    </td>
                    <td
                      className="max-w-[260px] truncate px-4 py-3 text-graphite"
                      title={card.kind === "order" ? itemsSummary(card.order) : `Qtd ${card.item.quantity}`}
                    >
                      {card.kind === "order" ? itemsSummary(card.order) : `Qtd ${card.item.quantity}`}
                    </td>
                    <td
                      className={`px-4 py-3 ${deadlineClass(card.kind === "order" ? card.order.productionDeadline : card.item.deadline)}`}
                    >
                      {(() => {
                        const deadline = card.kind === "order" ? card.order.productionDeadline : card.item.deadline;
                        return deadline ? formatDate(deadline) : "Sem prazo";
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {card.kind === "order" ? (card.order.internalKind ? INTERNAL_KIND_LABELS[card.order.internalKind] : formatPrice(orderBalanceDue(card.order))) : "Sem saldo"}
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        value={cardColumn(card)}
                        onChange={(v) => handleMove(card.id, v)}
                        className="border border-mist bg-paper px-2 py-1.5 text-xs focus:border-petrol"
                        options={STAGE_COLUMNS.map((col) => ({
                          value: col.key,
                          label: STAGE_LABELS[col.key as ProductionStage],
                        }))}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setEditingId(editingId === card.id ? null : card.id)}
                          className="label-caps text-[11px] text-graphite hover:text-petrol"
                        >
                          {editingId === card.id ? "Fechar" : "Editar"}
                        </button>
                        {renderDeadlineAlert(card)}
                        {renderNotice(card)}
                        {renderReview(card)}
                      </div>
                    </td>
                  </tr>
                  {editingId === card.id && (
                    <tr>
                      <td colSpan={7} className="bg-mist/10 px-4 py-3">
                        {renderEditForm(card)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <KanbanBoard
          columns={BOARD_COLUMNS}
          items={visibleCards}
          getItemId={(card) => card.id}
          getItemColumn={columnOf}
          onMove={handleMove}
          // "Avaliação enviada" se alcança a partir de Finalizado (marcando como enviada por fora) ou pelo botão Enviar pesquisa; só volta para Finalizado se foi marcada à mão.
          canMove={(card, key) => (key === "avaliacao" ? columnOf(card) === "finalizado" : !(columnOf(card) === "avaliacao" && key === "finalizado" && !reviewMarkedByHand(card)))}
          renderCard={(card) => (
            <div className="flex flex-col gap-2">
              {renderCardContent(card)}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingId(editingId === card.id ? null : card.id);
                }}
                className="label-caps self-start text-[10px] text-graphite hover:text-petrol"
              >
                {editingId === card.id ? "Fechar" : "Editar"}
              </button>
              {editingId === card.id && (
                <div onPointerDown={(e) => e.stopPropagation()}>{renderEditForm(card)}</div>
              )}
            </div>
          )}
        />
      )}
    </div>
  );
}
