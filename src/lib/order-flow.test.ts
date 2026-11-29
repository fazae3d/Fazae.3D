import { describe, expect, it } from "vitest";
import { stageAfterStatusChange, stageForNewOrder, statusAfterStageChange, statusForNewOrder } from "./order-flow";

describe("status do pedido move a etapa da produção", () => {
  it("Em preparação tira da fila e põe em produção", () => {
    expect(stageAfterStatusChange("Em preparação", "inicio")).toBe("em_producao");
    expect(stageAfterStatusChange("Em preparação", "em_producao")).toBeNull();
    expect(stageAfterStatusChange("Em preparação", "finalizado")).toBeNull();
  });

  it("Enviado, Em trânsito e Entregue finalizam o que estava na fila ou em produção", () => {
    for (const status of ["Enviado", "Em trânsito", "Entregue"] as const) {
      expect(stageAfterStatusChange(status, "inicio")).toBe("finalizado");
      expect(stageAfterStatusChange(status, "em_producao")).toBe("finalizado");
      expect(stageAfterStatusChange(status, "finalizado")).toBeNull();
    }
  });

  it("voltar para antes de produzir devolve a produção para a fila", () => {
    expect(stageAfterStatusChange("Pagamento aprovado", "em_producao")).toBe("inicio");
    expect(stageAfterStatusChange("Pedido recebido", "finalizado")).toBe("inicio");
    expect(stageAfterStatusChange("Pagamento aprovado", "inicio")).toBeNull();
  });

  it("não puxa para a produção o que não está nela e não mexe em cancelado", () => {
    expect(stageAfterStatusChange("Em preparação", "nao_aplicavel")).toBeNull();
    expect(stageAfterStatusChange("Entregue", undefined)).toBeNull();
    expect(stageAfterStatusChange("Cancelado", "em_producao")).toBeNull();
  });
});

describe("etapa da produção move o status do pedido", () => {
  it("Em produção vira Em preparação, vindo de qualquer status", () => {
    expect(statusAfterStageChange("em_producao", "Pedido recebido", false)).toBe("Em preparação");
    expect(statusAfterStageChange("em_producao", "Pagamento aprovado", true)).toBe("Em preparação");
    expect(statusAfterStageChange("em_producao", "Enviado", true)).toBe("Em preparação");
    expect(statusAfterStageChange("em_producao", "Em preparação", true)).toBeNull();
  });

  it("Finalizado deixa o pedido pronto para envio, sem enviar sozinho", () => {
    expect(statusAfterStageChange("finalizado", "Pagamento aprovado", true)).toBe("Em preparação");
    expect(statusAfterStageChange("finalizado", "Pedido recebido", false)).toBe("Em preparação");
    expect(statusAfterStageChange("finalizado", "Em preparação", true)).toBeNull();
    expect(statusAfterStageChange("finalizado", "Entregue", true)).toBeNull();
  });

  it("Início só mexe no status de pedido que já tinha saído", () => {
    expect(statusAfterStageChange("inicio", "Pagamento aprovado", true)).toBeNull();
    expect(statusAfterStageChange("inicio", "Em preparação", true)).toBeNull();
    expect(statusAfterStageChange("inicio", "Entregue", true)).toBe("Pagamento aprovado");
    expect(statusAfterStageChange("inicio", "Enviado", false)).toBe("Pedido recebido");
  });

  it("nunca revive pedido cancelado", () => {
    expect(statusAfterStageChange("em_producao", "Cancelado", true)).toBeNull();
    expect(statusAfterStageChange("finalizado", "Cancelado", true)).toBeNull();
  });
});

describe("pedido novo já nasce com status e etapa juntos", () => {
  it("a etapa acompanha um status mais adiantado, mas nunca recua", () => {
    expect(stageForNewOrder("Entregue", "inicio")).toBe("finalizado");
    expect(stageForNewOrder("Em preparação", "inicio")).toBe("em_producao");
    expect(stageForNewOrder("Pagamento aprovado", "inicio")).toBe("inicio");
    expect(stageForNewOrder("Pagamento aprovado", "em_producao")).toBe("em_producao");
    expect(stageForNewOrder("Pedido recebido", "nao_aplicavel")).toBe("nao_aplicavel");
  });

  it("o status acompanha uma etapa mais adiantada", () => {
    expect(statusForNewOrder("Pagamento aprovado", "em_producao")).toBe("Em preparação");
    expect(statusForNewOrder("Pedido recebido", "finalizado")).toBe("Em preparação");
    expect(statusForNewOrder("Pagamento aprovado", "inicio")).toBe("Pagamento aprovado");
    expect(statusForNewOrder("Entregue", "em_producao")).toBe("Entregue");
  });
});
