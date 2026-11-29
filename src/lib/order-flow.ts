import type { ProductionStage } from "@/generated/prisma/client";
import type { OrderStatus } from "@/server/types";

/**
 * Pedidos e Produção mostram o mesmo pedido de dois jeitos: o status do pedido (Pedido recebido, Pagamento aprovado, Em preparação,
 * Enviado...) e a etapa da produção (Início, Em produção, Finalizado). Estas duas regras mantêm os dois juntos: mover o pedido em uma
 * tela move na outra. Nenhuma delas mexe em pedido cancelado nem em pedido que não está na produção.
 */

const SHIPPED: OrderStatus[] = ["Enviado", "Em trânsito", "Entregue"];

/** A pessoa mudou o STATUS do pedido: para qual etapa da produção ele vai? `null` = a etapa continua como está. */
export function stageAfterStatusChange(status: OrderStatus, stage: ProductionStage | undefined): ProductionStage | null {
  if (!stage || stage === "nao_aplicavel" || status === "Cancelado") return null;
  switch (status) {
    case "Pedido recebido":
    case "Pagamento aprovado":
      // Voltou para antes de produzir: a produção também volta para a fila.
      return stage === "em_producao" || stage === "finalizado" ? "inicio" : null;
    case "Em preparação":
      // Começou a preparar: sai da fila e entra em produção. Já finalizado continua finalizado (pronto, esperando envio).
      return stage === "inicio" ? "em_producao" : null;
    default:
      // Enviado, em trânsito ou entregue: o que estava na fila ou em produção já está pronto.
      return stage === "inicio" || stage === "em_producao" ? "finalizado" : null;
  }
}

/**
 * A pessoa mudou a ETAPA da produção: qual passa a ser o status do pedido? `null` = o status continua como está.
 * `paid` diz se o pedido já foi pago (para onde voltar quando um pedido já enviado é devolvido à fila).
 */
export function statusAfterStageChange(stage: ProductionStage, status: OrderStatus, paid: boolean): OrderStatus | null {
  if (status === "Cancelado") return null;
  switch (stage) {
    case "inicio":
      // Entrar na fila não muda o status, a não ser que o pedido já tenha saído: aí volta para antes de produzir.
      return SHIPPED.includes(status) ? (paid ? "Pagamento aprovado" : "Pedido recebido") : null;
    case "em_producao":
      return status === "Em preparação" ? null : "Em preparação";
    case "finalizado":
      // Produzido, mas ainda não enviado: fica "Em preparação" (a fila "A enviar" de Pedidos mostra esses).
      return status === "Pedido recebido" || status === "Pagamento aprovado" ? "Em preparação" : null;
    default:
      return null;
  }
}

const STAGE_RANK: Record<ProductionStage, number> = { nao_aplicavel: 0, inicio: 1, em_producao: 2, finalizado: 3 };

/**
 * Na criação de um pedido (venda lançada no painel, item da produção virando venda) a etapa e o status já nascem juntos, mas só
 * "para frente": se o status é mais adiantado que a etapa, a etapa o acompanha; nunca se recua o que a pessoa escolheu de propósito.
 */
export function stageForNewOrder(status: OrderStatus, stage: ProductionStage): ProductionStage {
  const next = stageAfterStatusChange(status, stage);
  return next && STAGE_RANK[next] > STAGE_RANK[stage] ? next : stage;
}

/** Na criação: etapa em produção ou finalizada com pedido ainda "recebido" ou "pagamento aprovado" vira "Em preparação". */
export function statusForNewOrder(status: OrderStatus, stage: ProductionStage): OrderStatus {
  return (stage === "em_producao" || stage === "finalizado") && (status === "Pedido recebido" || status === "Pagamento aprovado") ? "Em preparação" : status;
}
