"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";
import {
  addOrder,
  findOrderById,
  generateOrderId,
  setOrderReadyPhotos,
  setOrderReviewSent,
  updateOrderProduction,
  type UpdateOrderResult,
} from "@/server/repositories/order-repository";
import {
  createProductionItem,
  deleteProductionItem,
  getProductionItem,
  setProductionItemReviewSent,
  updateProductionItem,
} from "@/server/repositories/production-item-repository";
import { getProduct } from "@/server/repositories/product-repository";
import { productionItemSaleSchema, type ProductionItemSaleInput } from "@/lib/admin-validation";
import { round2 } from "@/lib/money";
import type { ProductionStage } from "@/generated/prisma/client";
import type { Order, OrderItem, ProductionItem } from "@/server/types";
import { withMutationFallback } from "@/lib/db-fallback";
import { logAdminAction } from "@/server/audit";
import { sendProductionNotice, sendReadyPhotoNotice, sendReviewRequest } from "@/server/whatsapp/automation";
import { MAX_OUTGOING_BYTES, OUTGOING_PATH, createOutgoingUpload, deleteUnusedOutgoing, outgoingExtension, signedMediaUrls } from "@/server/whatsapp/media";
import { db } from "@/server/db";
import { MAX_READY_PHOTOS } from "@/lib/ready-photos";
import { isNoticeEvent } from "@/lib/stage-notices";
import { autoStageNotice } from "@/server/production-notices";

function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function requireAdmin() {
  if (ADMIN_AUTH_DISABLED) return true;
  const session = await auth();
  return session?.user?.role === "admin";
}

export async function updateProductionAction(
  orderId: string,
  data: { stage?: ProductionStage; deadline?: string | null; depositAmount?: number },
): Promise<UpdateOrderResult> {
  if (!(await requireAdmin())) {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  if (data.depositAmount !== undefined && (!Number.isFinite(data.depositAmount) || data.depositAmount < 0)) {
    return { success: false, error: "Informe um valor de sinal válido." };
  }
  // TODO(fase DB): remove o try/catch quando a Fazaê tiver o próprio banco, hoje a escrita real falharia sem Supabase configurado.
  const result = await withMutationFallback(() =>
    updateOrderProduction(orderId, {
      stage: data.stage,
      deadline: data.deadline === undefined ? undefined : data.deadline ? new Date(data.deadline) : null,
      depositAmount: data.depositAmount,
    }),
  );
  if (result.success) {
    await logAdminAction("pedido.producao", "Order", orderId, { etapa: data.stage, prazo: data.deadline, sinalRecebido: data.depositAmount });
    revalidatePath("/admin/producao");
    revalidatePath("/admin/pedidos");
    // A etapa nova também moveu o status do pedido (Pedidos e Produção andam juntos): fica registrado na Atividade. O cliente não recebe
    // aviso de status por isso: mover o card é um ato interno, os avisos ao cliente são os da etapa, abaixo, e os do status em Pedidos.
    if (result.statusChanged) {
      await logAdminAction("pedido.status", "Order", orderId, { de: result.previousStatus, para: result.order.status, origem: "Produção" });
      revalidatePath("/conta/pedidos");
      revalidatePath("/rastreamento");
    }
    // Aviso automático da etapa (só se a regra daquela etapa estiver ligada; nunca derruba a mudança de etapa).
    await autoStageNotice(orderId, data.stage);
  }
  return result;
}

/** Botão de aviso da tela Produção: manda a mensagem da etapa pelo Conversas (uma única vez por pedido e etapa). */
export async function sendProductionNoticeAction(orderId: string, event: string): Promise<{ success: true } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  if (!isNoticeEvent(event)) return { success: false, error: "Aviso inválido." };
  const sent = await sendProductionNotice(orderId, event);
  if (!sent.ok) return { success: false, error: sent.error };
  await logAdminAction("pedido.aviso-producao", "Order", orderId, { etapa: event, automatico: false });
  revalidatePath("/admin/producao");
  revalidatePath("/admin/conversas");
  return { success: true };
}

/** Botão "Enviar pesquisa" da tela Produção: manda o link de avaliação pelo Conversas (uma vez por pedido). */
export async function sendReviewRequestAction(orderId: string): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  const sent = await sendReviewRequest(orderId);
  if (!sent.ok) return { success: false, error: sent.error };
  await logAdminAction("pedido.pesquisa-avaliacao", "Order", orderId, {});
  revalidatePath("/admin/producao");
  revalidatePath("/admin/conversas");
  return { success: true, warning: sent.warning };
}

type ProductionItemResult = { success: true; item: ProductionItem } | { success: false; error: string };
type SimpleResult = { success: true } | { success: false; error: string };

export async function createProductionItemAction(input: {
  productSlug?: string;
  description: string;
  quantity: number;
  deadline?: string;
  notes?: string;
}): Promise<ProductionItemResult> {
  if (!(await requireAdmin())) {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  const description = input.description.trim();
  if (!description) {
    return { success: false, error: "Informe uma descrição para o item." };
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return { success: false, error: "Informe uma quantidade válida." };
  }
  return withMutationFallback(async () => {
    const item = await createProductionItem({
      productSlug: input.productSlug || undefined,
      description,
      quantity: input.quantity,
      deadline: input.deadline ? new Date(input.deadline) : undefined,
      notes: input.notes || undefined,
    });
    revalidatePath("/admin/producao");
    return { success: true, item };
  });
}

export async function updateProductionItemAction(
  id: string,
  data: { stage?: ProductionStage; deadline?: string | null; quantity?: number; notes?: string },
): Promise<ProductionItemResult> {
  if (!(await requireAdmin())) {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  return withMutationFallback(async () => {
    const item = await updateProductionItem(id, {
      stage: data.stage,
      deadline: data.deadline === undefined ? undefined : data.deadline ? new Date(data.deadline) : null,
      quantity: data.quantity,
      notes: data.notes,
    });
    if (!item) {
      return { success: false, error: "Item não encontrado." };
    }
    revalidatePath("/admin/producao");
    return { success: true, item };
  });
}

export async function deleteProductionItemAction(id: string): Promise<SimpleResult> {
  if (!(await requireAdmin())) {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  return withMutationFallback(async () => {
    await deleteProductionItem(id);
    revalidatePath("/admin/producao");
    return { success: true };
  });
}

type LaunchSaleResult = { success: true; order: Order } | { success: false; error: string };

/**
 * Turns an internal production item into a real sale: the Order takes over
 * the item's production stage and deadline (so it keeps its place on the
 * board, now as a "Pedido"), and the item itself is removed so it isn't
 * counted twice. Stock is deliberately untouched, the piece was made for
 * this sale, it never went through the catalog stock to begin with.
 */
export async function launchProductionItemAsSaleAction(
  itemId: string,
  input: ProductionItemSaleInput,
): Promise<LaunchSaleResult> {
  if (!(await requireAdmin())) {
    return { success: false, error: "Acesso restrito ao administrador." };
  }
  const parsed = productionItemSaleSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { channel, customerName, customerPhone, paymentMethod, status, quantity, unitPrice, material, color } =
    parsed.data;

  return withMutationFallback(async () => {
    const item = await getProductionItem(itemId);
    if (!item) {
      return { success: false, error: "Item não encontrado." };
    }

    const product = item.productSlug ? await getProduct(item.productSlug) : undefined;
    const line: OrderItem = product
      ? {
          productSlug: product.slug,
          name: product.name,
          categoryName: product.categoryName,
          material: material || "",
          color: color || "",
          quantity,
          price: unitPrice,
        }
      : {
          productSlug: `avulso-${slugify(item.description) || "item"}`,
          name: item.description,
          categoryName: "Avulso",
          material: "",
          color: "",
          quantity,
          price: unitPrice,
        };

    const subtotal = round2(unitPrice * quantity);
    const order: Order = {
      id: generateOrderId(),
      createdAt: new Date().toISOString(),
      channel,
      customerName,
      customerPhone: customerPhone || undefined,
      items: [line],
      subtotal,
      shipping: 0,
      discount: 0,
      total: subtotal,
      paymentMethod,
      status,
      productionDeadline: item.deadline,
    };

    // Item já finalizado com unidades somadas ao estoque: a venda tira essas peças do estoque (senão ficariam contadas duas vezes).
    const created = await addOrder(order, {
      productionStage: item.stage,
      reserveStock: Boolean(item.productSlug) && item.stockAddedQty > 0,
    });
    await deleteProductionItem(item.id);
    await logAdminAction("venda.producao", "Order", created.id, { item: item.description, cliente: customerName, total: created.total });

    revalidatePath("/admin/producao");
    revalidatePath("/admin/pedidos");
    revalidatePath("/admin/financas");
    revalidatePath("/admin");
    return { success: true, order: created };
  });
}

/**
 * Marca o cartão finalizado como "Avaliação enviada" (a pesquisa foi mandada por fora do sistema, pelo celular, por exemplo) ou desfaz
 * a marcação. Não envia nada ao cliente. Só vale para cartão em "Finalizado".
 */
export async function markReviewSentAction(kind: "order" | "item", id: string, sent: boolean): Promise<{ success: true } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  if (kind !== "order" && kind !== "item") return { success: false, error: "Cartão inválido." };
  const result = await withMutationFallback(async () => {
    if (kind === "order") {
      const order = await findOrderById(id);
      if (!order) return { success: false as const, error: "Pedido não encontrado." };
      if (order.productionStage !== "finalizado") return { success: false as const, error: "Só um pedido finalizado pode ir para Avaliação enviada." };
      await setOrderReviewSent(id, sent);
    } else {
      const item = await getProductionItem(id);
      if (!item) return { success: false as const, error: "Item não encontrado." };
      if (item.stage !== "finalizado") return { success: false as const, error: "Só um item finalizado pode ir para Avaliação enviada." };
      await setProductionItemReviewSent(id, sent);
    }
    return { success: true as const };
  });
  if (result.success) {
    await logAdminAction(sent ? "producao.avaliacao-marcada" : "producao.avaliacao-desfeita", kind === "order" ? "Order" : "ProductionItem", id, {});
    revalidatePath("/admin/producao");
  }
  return result;
}

const READY_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Foto do produto pronto, passo 1: endereço para o navegador mandar a foto direto para o armazenamento (privado). */
export async function prepareReadyPhotoAction(
  orderId: string,
  input: { fileName: string; contentType: string; size: number },
): Promise<{ success: true; path: string; uploadUrl: string } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  if (!READY_PHOTO_TYPES.includes(input.contentType)) return { success: false, error: "Escolha uma foto (JPG, PNG ou WEBP)." };
  if (!Number.isFinite(input.size) || input.size <= 0) return { success: false, error: "Foto vazia." };
  if (input.size > MAX_OUTGOING_BYTES) return { success: false, error: "A foto passa de 25 MB. Escolha uma menor." };
  const order = await findOrderById(orderId);
  if (!order) return { success: false, error: "Pedido não encontrado." };
  const created = await createOutgoingUpload(outgoingExtension(input.fileName, input.contentType));
  if (!created.ok) return { success: false, error: created.error };
  return { success: true, path: created.path, uploadUrl: created.uploadUrl };
}

/**
 * Foto do produto pronto, passo 2: guarda no pedido a lista de fotos, na ordem (as que já estavam e as que o navegador acabou de subir).
 * Fotos tiradas da lista são apagadas do armazenamento. Depois que o aviso de pronto saiu, a lista não muda mais. Devolve os endereços
 * para mostrar na tela.
 */
export async function saveReadyPhotosAction(
  orderId: string,
  paths: string[],
): Promise<{ success: true; photos: { path: string; url: string }[] } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  const list = [...new Set(paths)];
  if (list.length > MAX_READY_PHOTOS) return { success: false, error: `No máximo ${MAX_READY_PHOTOS} fotos por pedido.` };
  if (list.some((p) => !OUTGOING_PATH.test(p))) return { success: false, error: "Foto inválida." };
  const order = await findOrderById(orderId);
  if (!order) return { success: false, error: "Pedido não encontrado." };
  if (await db.waMessage.findUnique({ where: { ref: `pedido:${orderId}:pronto` }, select: { id: true } })) {
    return { success: false, error: "As fotos já foram enviadas ao cliente e não mudam mais." };
  }
  const urls = await signedMediaUrls(list);
  if (list.some((p) => !urls[p])) return { success: false, error: "Alguma foto não chegou ao armazenamento. Tente de novo." };
  const saved = await withMutationFallback(async () =>
    (await setOrderReadyPhotos(orderId, list)) ? ({ success: true as const }) : ({ success: false as const, error: "Pedido não encontrado." }),
  );
  if (!saved.success) return saved;
  const removed = (order.readyPhotoPaths ?? []).filter((p) => !list.includes(p));
  try {
    await deleteUnusedOutgoing(removed);
  } catch (error) {
    console.error("[producao] não apagou fotos tiradas", error);
  }
  await logAdminAction("pedido.foto-pronto", "Order", orderId, { fotos: list.length });
  revalidatePath("/admin/producao");
  return { success: true, photos: list.map((path) => ({ path, url: urls[path] })) };
}

/** Botão "Enviar ao cliente": manda a foto do produto pronto com a mensagem de pedido pronto pelo Conversas (uma vez por pedido). */
export async function sendReadyPhotoAction(orderId: string): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  if (!(await requireAdmin())) return { success: false, error: "Acesso restrito ao administrador." };
  const sent = await sendReadyPhotoNotice(orderId);
  if (!sent.ok) return { success: false, error: sent.error };
  await logAdminAction("pedido.aviso-producao", "Order", orderId, { etapa: "pronto", foto: true, automatico: false });
  revalidatePath("/admin/producao");
  revalidatePath("/admin/conversas");
  return { success: true, warning: sent.warning };
}
