import type { ProductionStage } from "@/generated/prisma/client";
import { stageNoticeFor } from "@/lib/stage-notices";
import { logAdminAction } from "@/server/audit";
import { getStoreRules } from "@/server/store-rules";
import { sendProductionNotice } from "@/server/whatsapp/automation";

/**
 * Aviso automático ao cliente quando o pedido entra em uma etapa da produção (só se a regra daquela etapa estiver ligada em Regras da
 * loja, e uma única vez por pedido e etapa). Nunca derruba a mudança de etapa: qualquer erro só vai para o log.
 */
export async function autoStageNotice(orderId: string, stage: ProductionStage | undefined): Promise<void> {
  const notice = stageNoticeFor(stage);
  if (!notice) return;
  try {
    const rules = await getStoreRules({ fresh: true });
    if (rules.automation[notice.autoRule]) {
      const sent = await sendProductionNotice(orderId, notice.event);
      if (sent.ok) await logAdminAction("pedido.aviso-producao", "Order", orderId, { etapa: notice.event, automatico: true });
    }
  } catch (error) {
    console.error("[producao] erro no aviso automático", error);
  }
}
