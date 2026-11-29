import { isValidPixKey, looksLikeBrCode, normalizePixKey, pixKeyFromBrCode } from "@/lib/pix";

/**
 * Regras da loja editáveis em /admin/configuracoes/regras: números, prazos, textos padrão e dados da empresa que antes ficavam fixos
 * no código. Tudo tem um valor padrão igual ao que a loja já usava, então nada muda até alguém editar.
 * Uma regra nova entra aqui (tipo, padrão e campo) e aparece sozinha na tela; não precisa de migração do banco.
 */

export type StoreRules = {
  company: {
    legalName: string;
    cnpj: string;
    street: string;
    neighborhood: string;
    city: string;
    state: string;
    zip: string;
    instagramUrl: string;
    tagline: string;
    pixNotice: string;
  };
  shipping: { standardCost: number; standardEta: string; expressCost: number; expressEta: string };
  localDelivery: { cities: string[]; state: string; etaText: string };
  payments: { installments: number; welcomeCouponCode: string; welcomeCouponText: string };
  /** Pix que sai no orçamento (QR code e copia e cola): chave da loja e quanto do total o QR já cobra (sinal). */
  pix: { key: string; depositPct: number };
  storefront: { lowStockThreshold: number; scarcityThreshold: number; returnDays: number };
  automation: {
    abandonedCartHours: number;
    abandonedCartSecondDays: number;
    pendingOrderExpireDays: number;
    reactivationDays: number;
    reminderCooldownDays: number;
    /** Avisos por WhatsApp sozinhos ao mudar a etapa na Produção (desligado: só os botões manuais da tela Produção). */
    /** Intervalo entre duas mensagens automáticas (cadências e campanhas), em minutos: o sistema sorteia um valor entre o mínimo e o máximo. 0 no mínimo = sem intervalo. */
    sendGapMinMinutes: number;
    sendGapMaxMinutes: number;
    queueNoticeAuto: boolean;
    productionNoticeAuto: boolean;
    readyNoticeAuto: boolean;
    /** Dias que o painel guarda fotos e áudios das conversas (0 = para sempre). Depois disso o arquivo sai do painel e continua no WhatsApp. */
    mediaKeepDays: number;
    /** Igual, para vídeos e documentos (pesam muito mais e gastam o espaço do armazenamento). */
    bigFileKeepDays: number;
  };
  reviews: { rewardValue: number; rewardMinSubtotal: number };
  finance: {
    growthMultiplier: number;
    growthMonths: number;
    autoPayInstallments: boolean;
    /** Conta que vence em até tantos dias aparece em "Precisa de atenção". */
    dueSoonDays: number;
    /** Pedido com saldo a receber há tantos dias ou mais é marcado como parado. */
    receivableLateDays: number;
    /** Limite de faturamento do MEI no ano (R$); 0 esconde o acompanhamento. */
    meiAnnualLimit: number;
    /** Mensagem de cobrança do saldo de um pedido (botão Cobrar em Finanças, A receber). */
    chargeMessage: string;
    /** Produto em estoque sem venda há tantos dias é considerado parado (Resultado, Estoque parado). */
    stockIdleDays: number;
  };
  quote: { validityDays: number; deliveryText: string; paymentText: string; notesText: string; whatsappText: string };
  production: { deadlineBusinessDays: number; alertBusinessDays: number };
  owner: { email: string };
  texts: { whatsappMessage: string; customOrderIntro: string };
};

/** Variáveis que a mensagem do orçamento por WhatsApp aceita (ver quoteWhatsAppMessage). */
export const QUOTE_WHATSAPP_VARIABLES = ["nome", "numero", "total", "economia", "validade", "link"] as const;

/** Variáveis que a mensagem de cobrança aceita (ver chargeMessageText em lib/receivables). */
export const CHARGE_MESSAGE_VARIABLES = ["nome", "pedido", "saldo"] as const;

export const DEFAULT_CHARGE_MESSAGE = "Oi {{nome}}, tudo bem? Passando para lembrar do saldo de {{saldo}} do pedido {{pedido}} da Fazaê 3D. Qualquer dúvida, é só chamar.";

export const DEFAULT_QUOTE_WHATSAPP_TEXT = "{{nome}}, segue o orçamento {{numero}} da Fazaê 3D, no valor de {{total}}. {{economia}} A condição vale até {{validade}}:\n{{link}}";

export const DEFAULT_RULES: StoreRules = {
  company: {
    legalName: "Fazaê 3D",
    cnpj: process.env.NEXT_PUBLIC_COMPANY_CNPJ ?? "",
    street: "Rua Luís Nogueira Filho, 419",
    neighborhood: "Nova Esperança",
    city: "Parnamirim",
    state: "RN",
    zip: "59144-336",
    instagramUrl: "https://instagram.com/fazae.3d",
    tagline: "Você imagina. A gente cria.",
    pixNotice:
      "No Pix, o nome do recebedor pode aparecer diferente de Fazaê. Isso acontece porque ainda somos MEI e o Pix sai no nome do nosso titular. Pode pagar tranquilo, o pagamento é nosso e é seguro.",
  },
  shipping: { standardCost: 24.9, standardEta: "5 a 8 dias úteis", expressCost: 39.9, expressEta: "2 a 3 dias úteis" },
  localDelivery: { cities: ["Natal", "Parnamirim"], state: "RN", etaText: "Entrega em até 48h" },
  payments: { installments: 3, welcomeCouponCode: "FAZAE10", welcomeCouponText: "10% OFF na primeira compra" },
  pix: { key: "", depositPct: 50 },
  storefront: { lowStockThreshold: 5, scarcityThreshold: 2, returnDays: 7 },
  automation: { abandonedCartHours: 2, abandonedCartSecondDays: 3, pendingOrderExpireDays: 4, reactivationDays: 120, reminderCooldownDays: 30, sendGapMinMinutes: 3, sendGapMaxMinutes: 8, queueNoticeAuto: false, productionNoticeAuto: false, readyNoticeAuto: false, mediaKeepDays: 90, bigFileKeepDays: 14 },
  reviews: { rewardValue: 5, rewardMinSubtotal: 30 },
  finance: { growthMultiplier: 5, growthMonths: 12, autoPayInstallments: true, dueSoonDays: 3, receivableLateDays: 7, meiAnnualLimit: 81000, chargeMessage: DEFAULT_CHARGE_MESSAGE, stockIdleDays: 60 },
  quote: {
    validityDays: 7,
    deliveryText: "7 a 10 dias úteis após a confirmação do pagamento.",
    paymentText: "Pix ou cartão de crédito. Para iniciar a produção pedimos 50% de sinal; o restante é pago antes do envio ou da retirada.",
    notesText:
      "Peças impressas em 3D: pequenas variações de textura e tonalidade são características do processo. Cores e modelo são confirmados com você antes de produzir.",
    whatsappText: DEFAULT_QUOTE_WHATSAPP_TEXT,
  },
  production: { deadlineBusinessDays: 10, alertBusinessDays: 7 },
  owner: { email: "" },
  texts: {
    whatsappMessage: "Olá! Tenho uma ideia para imprimir em 3D.",
    customOrderIntro:
      "Não achou o que precisa no catálogo? Conta pra gente o que você imagina, com material, cor, tamanho e referências, e a gente monta a peça perfeita para você.",
  },
};

export type RuleGroupKey = "empresa" | "frete" | "pagamento" | "vitrine" | "automacao" | "clientes" | "financas" | "orcamento" | "producao" | "avisos" | "textos";

export const RULE_GROUPS: { key: RuleGroupKey; title: string; description: string }[] = [
  { key: "empresa", title: "Dados da empresa", description: "Aparecem no rodapé, nas páginas legais, no Google, nos e-mails e no PDF do orçamento." },
  { key: "frete", title: "Frete e entrega", description: "Valores e prazos usados quando o CEP não permite calcular o frete real, e a entrega própria na sua região." },
  { key: "pagamento", title: "Pagamento e promoções", description: "Parcelamento mostrado na loja e o cupom de boas-vindas (barra de anúncios, carrinho, newsletter e e-mails)." },
  { key: "vitrine", title: "Vitrine", description: "Quando aparecem os selos de estoque e o prazo de troca citado no site." },
  { key: "automacao", title: "Lembretes e prazos automáticos", description: "Carrinho abandonado, Pix parado, pedidos sem pagamento, clientes que sumiram e o prazo de guarda dos arquivos do WhatsApp." },
  { key: "clientes", title: "Avaliações e recompensa", description: "Cupom que o cliente ganha ao avaliar um pedido." },
  { key: "financas", title: "Finanças", description: "Meta de crescimento e como as parcelas do cartão são contadas no caixa." },
  { key: "orcamento", title: "Orçamento padrão", description: "Valores que já vêm preenchidos ao criar um orçamento novo (dá para mudar em cada um)." },
  { key: "producao", title: "Prazos de produção", description: "Prazo de entrega combinado com o cliente, em dias úteis (segunda a sexta): já vem preenchido nos pedidos que entram na Produção, e a tela Produção avisa quando está chegando." },
  { key: "textos", title: "Textos do site", description: "Mensagem que abre o WhatsApp e a introdução da página de peça sob encomenda." },
  { key: "avisos", title: "Avisos para você", description: "Para onde vão os avisos de pedido, pagamento e contato do site." },
];

export type FieldKind = "number" | "money" | "percent" | "text" | "textarea" | "list" | "email" | "url" | "toggle";

export type FieldSpec = {
  path: string;
  group: RuleGroupKey;
  label: string;
  hint?: string;
  kind: FieldKind;
  min?: number;
  max?: number;
  step?: number;
  /** Número inteiro (dias, horas, parcelas...). */
  integer?: boolean;
  maxLength?: number;
  /** Pode ficar vazio. */
  optional?: boolean;
  /** Unidade mostrada ao lado do campo (ex.: "dias"). */
  unit?: string;
};

export const RULE_FIELDS: FieldSpec[] = [
  { path: "company.legalName", group: "empresa", label: "Nome da empresa", kind: "text", maxLength: 80 },
  { path: "company.cnpj", group: "empresa", label: "CNPJ", hint: "Aparece no rodapé quando preenchido. Deixe vazio enquanto não tiver.", kind: "text", maxLength: 24, optional: true },
  { path: "company.street", group: "empresa", label: "Rua e número", kind: "text", maxLength: 100 },
  { path: "company.neighborhood", group: "empresa", label: "Bairro", kind: "text", maxLength: 60 },
  { path: "company.city", group: "empresa", label: "Cidade", kind: "text", maxLength: 60 },
  { path: "company.state", group: "empresa", label: "Estado (sigla)", kind: "text", maxLength: 2 },
  { path: "company.zip", group: "empresa", label: "CEP", kind: "text", maxLength: 9 },
  { path: "company.instagramUrl", group: "empresa", label: "Endereço do Instagram", hint: "Link completo, ex.: https://instagram.com/fazae.3d", kind: "url", maxLength: 200 },
  { path: "company.tagline", group: "empresa", label: "Slogan", hint: "Aparece no rodapé, no Google e nos e-mails.", kind: "text", maxLength: 120 },
  { path: "company.pixNotice", group: "empresa", label: "Aviso sobre o nome no Pix", hint: "Mostrado no pagamento. Apague quando o Pix sair no nome da empresa (deixe vazio para não mostrar).", kind: "textarea", maxLength: 500, optional: true },

  { path: "shipping.standardCost", group: "frete", label: "Frete padrão: valor", hint: "Usado quando o frete real por CEP não está disponível.", kind: "money", min: 0, max: 500 },
  { path: "shipping.standardEta", group: "frete", label: "Frete padrão: prazo", hint: "Ex.: 5 a 8 dias úteis", kind: "text", maxLength: 60 },
  { path: "shipping.expressCost", group: "frete", label: "Frete expresso: valor", kind: "money", min: 0, max: 500 },
  { path: "shipping.expressEta", group: "frete", label: "Frete expresso: prazo", kind: "text", maxLength: 60 },
  { path: "localDelivery.cities", group: "frete", label: "Cidades com entrega própria", hint: "Uma por linha. O valor mínimo e a taxa ficam na aba Loja.", kind: "list", maxLength: 60 },
  { path: "localDelivery.state", group: "frete", label: "Estado da entrega própria (sigla)", kind: "text", maxLength: 2 },
  { path: "localDelivery.etaText", group: "frete", label: "Prazo da entrega própria", hint: "Ex.: Entrega em até 48h", kind: "text", maxLength: 60 },

  { path: "payments.installments", group: "pagamento", label: "Parcelas sem juros", hint: "Aparece nos produtos e na barra de anúncios. 1 desliga a mensagem de parcelamento.", kind: "number", min: 1, max: 12, integer: true, unit: "x" },
  { path: "payments.welcomeCouponCode", group: "pagamento", label: "Cupom de boas-vindas (código)", hint: "Precisa existir em Cupons. Deixe vazio para não divulgar nenhum cupom.", kind: "text", maxLength: 30, optional: true },
  { path: "payments.welcomeCouponText", group: "pagamento", label: "Cupom de boas-vindas (o que ele dá)", hint: "Ex.: 10% OFF na primeira compra", kind: "text", maxLength: 80, optional: true },

  { path: "pix.key", group: "pagamento", label: "Chave Pix da loja", hint: "Sai no orçamento com QR code e “copia e cola”. Pode ser CPF ou CNPJ (só números), telefone com +55, e-mail ou chave aleatória. Copie a chave no app do banco (Pix, Minhas chaves); não é o código “copia e cola” de um QR. Vazio = o orçamento sai sem Pix.", kind: "text", maxLength: 400, optional: true },
  { path: "pix.depositPct", group: "pagamento", label: "Quanto do orçamento o QR já cobra", hint: "50 = o QR vem com o valor do sinal (metade). 100 = o valor total. 0 = QR sem valor, o cliente digita quanto vai pagar.", kind: "number", min: 0, max: 100, integer: true, unit: "%" },

  { path: "storefront.lowStockThreshold", group: "vitrine", label: "Estoque baixo a partir de", hint: "Peças com estoque até esse número entram em “estoque baixo” no painel.", kind: "number", min: 1, max: 100, integer: true, unit: "peças" },
  { path: "storefront.scarcityThreshold", group: "vitrine", label: "Selo “Últimas peças” até", hint: "Quanto menor, mais honesto o selo. Acima de 3 ele aparece em quase tudo.", kind: "number", min: 1, max: 20, integer: true, unit: "peças" },
  { path: "storefront.returnDays", group: "vitrine", label: "Prazo de troca e devolução", hint: "A lei garante 7 dias de arrependimento nas compras online; aumente só se for oferecer mais.", kind: "number", min: 7, max: 90, integer: true, unit: "dias" },

  { path: "automation.abandonedCartHours", group: "automacao", label: "Carrinho abandonado: 1º lembrete depois de", hint: "A verificação roda uma vez por dia.", kind: "number", min: 1, max: 72, integer: true, unit: "horas" },
  { path: "automation.abandonedCartSecondDays", group: "automacao", label: "Carrinho abandonado: 2º lembrete depois de", kind: "number", min: 1, max: 30, integer: true, unit: "dias" },
  { path: "automation.pendingOrderExpireDays", group: "automacao", label: "Pedido sem pagamento expira em", hint: "Depois disso o pedido é cancelado e o estoque volta.", kind: "number", min: 1, max: 30, integer: true, unit: "dias" },
  { path: "automation.reactivationDays", group: "automacao", label: "Cliente “sumido” depois de", hint: "Entra na lista “Para reativar” e nas regras de reativação.", kind: "number", min: 30, max: 730, integer: true, unit: "dias" },
  { path: "automation.reminderCooldownDays", group: "automacao", label: "Intervalo entre lembretes ao mesmo cliente", kind: "number", min: 1, max: 365, integer: true, unit: "dias" },
  {
    path: "automation.sendGapMinMinutes",
    group: "automacao",
    label: "Intervalo mínimo entre mensagens automáticas",
    hint: "Depois de cada mensagem das cadências e campanhas, o sistema espera pelo menos isto antes da próxima, para não mandar tudo de uma vez (evita bloqueio do número). Também se ajusta em Conversas, Cadências.",
    kind: "number",
    min: 0,
    max: 240,
    integer: true,
    unit: "min",
  },
  {
    path: "automation.sendGapMaxMinutes",
    group: "automacao",
    label: "Intervalo máximo entre mensagens automáticas",
    hint: "O tempo de espera varia entre o mínimo e este valor (parece mais natural do que um intervalo fixo). Precisa ser igual ou maior que o mínimo.",
    kind: "number",
    min: 0,
    max: 480,
    integer: true,
    unit: "min",
  },
  {
    path: "automation.bigFileKeepDays",
    group: "automacao",
    label: "Guardar vídeos e documentos das conversas por",
    hint: "O armazenamento do painel é cobrado pelo espaço usado e vídeos pesam muito. Depois deste prazo o vídeo ou documento sai do painel (a mensagem fica e o arquivo continua no WhatsApp). A limpeza roda 1 vez por dia. 0 = guardar para sempre.",
    kind: "number",
    min: 0,
    max: 3650,
    integer: true,
    unit: "dias",
  },
  {
    path: "automation.mediaKeepDays",
    group: "automacao",
    label: "Guardar fotos e áudios das conversas por",
    hint: "Mesmo funcionamento, para fotos e áudios (pesam menos, então o prazo pode ser maior). 0 = guardar para sempre.",
    kind: "number",
    min: 0,
    max: 3650,
    integer: true,
    unit: "dias",
  },
  {
    path: "automation.queueNoticeAuto",
    group: "automacao",
    label: "Avisar sozinho quando o pedido ficar na fila (etapa Início)",
    hint: "Desligado: na tela Produção aparece o botão de aviso para você enviar quando quiser. Ligado: ao mudar o pedido para \"Início\", a mensagem sai sozinha pelo Conversas (uma única vez por pedido). Os textos se editam em Conversas, Ajustes.",
    kind: "toggle",
  },
  {
    path: "automation.productionNoticeAuto",
    group: "automacao",
    label: "Avisar sozinho quando a produção começar (etapa Em produção)",
    hint: "Desligado: só o botão manual na tela Produção. Ligado: ao mudar o pedido para \"Em produção\", a mensagem sai sozinha pelo Conversas (uma única vez por pedido).",
    kind: "toggle",
  },
  {
    path: "automation.readyNoticeAuto",
    group: "automacao",
    label: "Avisar sozinho quando o pedido ficar pronto (etapa Finalizado)",
    hint: "Desligado: só o botão manual na tela Produção. Ligado: ao mudar o pedido para \"Finalizado\", a mensagem sai sozinha pelo Conversas (uma única vez por pedido).",
    kind: "toggle",
  },

  { path: "reviews.rewardValue", group: "clientes", label: "Cupom ao avaliar: valor", hint: "Desconto em reais que o cliente ganha ao avaliar um pedido entregue.", kind: "money", min: 0, max: 200 },
  { path: "reviews.rewardMinSubtotal", group: "clientes", label: "Cupom ao avaliar: compra mínima", kind: "money", min: 0, max: 1000 },

  { path: "finance.growthMultiplier", group: "financas", label: "Crescer o faturamento mensal em", hint: "Ex.: 5 significa chegar a 5 vezes o faturamento do começo.", kind: "number", min: 1.1, max: 100, step: 0.1, unit: "vezes" },
  { path: "finance.growthMonths", group: "financas", label: "No prazo de", kind: "number", min: 1, max: 60, integer: true, unit: "meses" },
  {
    path: "finance.dueSoonDays",
    group: "financas",
    label: "Avisar contas que vencem em até",
    hint: "Contas a pagar que vencem dentro desse prazo aparecem em \"Precisa de atenção\" na Visão geral de Finanças.",
    kind: "number",
    min: 1,
    max: 30,
    integer: true,
    unit: "dias",
  },
  {
    path: "finance.receivableLateDays",
    group: "financas",
    label: "Pedido com saldo a receber fica parado depois de",
    hint: "Pedido lançado no painel com saldo em aberto há esse tempo ou mais aparece como parado em Finanças, A receber.",
    kind: "number",
    min: 1,
    max: 90,
    integer: true,
    unit: "dias",
  },
  {
    path: "finance.meiAnnualLimit",
    group: "financas",
    label: "Limite de faturamento do MEI no ano",
    hint: "Finanças acompanha o faturamento do ano contra este limite. O valor oficial do MEI é R$ 81.000 por ano; no primeiro ano ele é proporcional aos meses de atividade, então confirme com seu contador. 0 esconde o acompanhamento.",
    kind: "money",
    min: 0,
    max: 10000000,
  },
  {
    path: "finance.chargeMessage",
    group: "financas",
    label: "Mensagem para cobrar o saldo de um pedido",
    hint: "Já vem escrita na caixa do Conversas quando você clica em Cobrar (nada é enviado até você apertar Enviar). Use {{nome}} (primeiro nome), {{pedido}} e {{saldo}}.",
    kind: "textarea",
    maxLength: 500,
  },
  {
    path: "finance.stockIdleDays",
    group: "financas",
    label: "Estoque parado: produto sem vender há",
    hint: "Em Finanças, Resultado, o estoque de pronta entrega que não vende há esse tempo (ou nunca vendeu) aparece como parado, para você decidir o que promover.",
    kind: "number",
    min: 7,
    max: 365,
    integer: true,
    unit: "dias",
  },
  { path: "finance.autoPayInstallments", group: "financas", label: "Parcela vencida conta como paga sozinha", hint: "Ligado: no dia do vencimento a parcela sai do caixa automaticamente. Desligado: ela fica “vencida” até você marcar como paga em Finanças (Contas do mês), e só então sai do caixa.", kind: "toggle" },

  { path: "quote.validityDays", group: "orcamento", label: "Validade", kind: "number", min: 1, max: 90, integer: true, unit: "dias" },
  {
    path: "production.deadlineBusinessDays",
    group: "producao",
    label: "Prazo de produção (dias úteis)",
    hint: "Quando um pedido entra na Produção (orçamento aprovado, venda manual, encomenda), o prazo de finalização já vem preenchido com a data de hoje mais estes dias úteis, sem contar sábado e domingo. Dá para mudar o prazo de cada pedido na tela Produção.",
    kind: "number",
    min: 1,
    max: 90,
    integer: true,
    unit: "dias úteis",
  },
  {
    path: "production.alertBusinessDays",
    group: "producao",
    label: "Avisar a partir de qual dia útil",
    hint: "Quando o pedido chega neste dia útil, a tela Produção mostra o alerta \"perto do prazo\" e o menu ganha um número. Com prazo de 10 e aviso no 7º, o alerta aparece quando faltam 3 dias úteis. Precisa ser menor que o prazo.",
    kind: "number",
    min: 1,
    max: 90,
    integer: true,
    unit: "dia útil",
  },
  { path: "quote.deliveryText", group: "orcamento", label: "Prazo de entrega", kind: "textarea", maxLength: 300 },
  { path: "quote.paymentText", group: "orcamento", label: "Forma de pagamento", kind: "textarea", maxLength: 500 },
  { path: "quote.notesText", group: "orcamento", label: "Observações", kind: "textarea", maxLength: 800, optional: true },
  {
    path: "quote.whatsappText",
    group: "orcamento",
    label: "Mensagem do orçamento no WhatsApp",
    hint: "Texto enviado ao cliente junto com o link do orçamento. Use {{nome}} (primeiro nome), {{numero}}, {{total}}, {{validade}}, {{link}} (obrigatório) e {{economia}} (frase de desconto ou frete grátis, some sozinha quando não houver). Quebras de linha valem.",
    kind: "textarea",
    maxLength: 800,
  },

  { path: "owner.email", group: "avisos", label: "E-mail para receber avisos", hint: "Recebe novo pedido, pagamento aprovado e mensagens do formulário de contato. Vazio usa o e-mail configurado no servidor.", kind: "email", maxLength: 120, optional: true },
  { path: "texts.whatsappMessage", group: "textos", label: "Mensagem pronta do WhatsApp", hint: "Texto que já vem escrito quando o cliente clica em “Fazer orçamento no WhatsApp”.", kind: "textarea", maxLength: 300 },
  { path: "texts.customOrderIntro", group: "textos", label: "Introdução da página Sob encomenda", hint: "Frase logo abaixo do título da página /personalizado.", kind: "textarea", maxLength: 400 },
];

/* ---------- leitura e escrita por caminho ("shipping.standardCost") ---------- */

export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), obj);
}

export function setPath(obj: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".");
  let cursor = obj;
  for (const key of keys.slice(0, -1)) {
    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]] = value;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Valida um valor contra o campo. Devolve o valor limpo ou a mensagem de erro (em português, citando o campo). */
export function validateField(spec: FieldSpec, raw: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  const name = spec.label;
  if (spec.kind === "toggle") {
    if (typeof raw === "boolean") return { ok: true, value: raw };
    if (raw === "true" || raw === "false") return { ok: true, value: raw === "true" };
    return { ok: false, error: `${name}: escolha ligado ou desligado.` };
  }
  if (spec.kind === "list") {
    const items = (Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : [])
      .map((v) => String(v).trim())
      .filter(Boolean);
    const unique = [...new Set(items)];
    if (unique.length > 30) return { ok: false, error: `${name}: no máximo 30 itens.` };
    if (unique.some((v) => v.length > (spec.maxLength ?? 80))) return { ok: false, error: `${name}: algum item é longo demais.` };
    return { ok: true, value: unique };
  }
  if (spec.kind === "number" || spec.kind === "money" || spec.kind === "percent") {
    const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(",", "."));
    if (!Number.isFinite(n)) return { ok: false, error: `${name}: informe um número válido.` };
    if (spec.integer && !Number.isInteger(n)) return { ok: false, error: `${name}: use um número inteiro.` };
    if (spec.min !== undefined && n < spec.min) return { ok: false, error: `${name}: o mínimo é ${spec.min}.` };
    if (spec.max !== undefined && n > spec.max) return { ok: false, error: `${name}: o máximo é ${spec.max}.` };
    return { ok: true, value: spec.kind === "money" ? Math.round(n * 100) / 100 : n };
  }
  const text = typeof raw === "string" ? raw.trim() : raw === null || raw === undefined ? "" : String(raw).trim();
  if (!text) return spec.optional ? { ok: true, value: "" } : { ok: false, error: `${name}: preencha este campo.` };
  if (spec.maxLength && text.length > spec.maxLength) return { ok: false, error: `${name}: passa de ${spec.maxLength} caracteres.` };
  if (spec.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return { ok: false, error: `${name}: e-mail inválido.` };
  if (spec.kind === "url" && !/^https?:\/\/\S+$/i.test(text)) return { ok: false, error: `${name}: use um link que comece com https://` };
  if (spec.path === "company.state" || spec.path === "localDelivery.state") {
    if (!/^[A-Za-z]{2}$/.test(text)) return { ok: false, error: `${name}: use a sigla com 2 letras (ex.: RN).` };
    return { ok: true, value: text.toUpperCase() };
  }
  if (spec.path === "pix.key") {
    // Colou o "copia e cola" no lugar da chave: se o código traz a chave, usa; senão explica onde achar a chave.
    if (looksLikeBrCode(text)) {
      const fromCode = pixKeyFromBrCode(text);
      if (fromCode && isValidPixKey(fromCode)) return { ok: true, value: fromCode };
      return {
        ok: false,
        error: `${name}: isso é um código “Pix copia e cola” (de um QR da loja ou de uma cobrança), não a chave. Esse tipo de código não aceita o valor de cada orçamento. Use a chave Pix da conta: no app do banco, abra Pix, Minhas chaves, e copie a chave aleatória (algo como 123e4567-e89b-12d3-a456-426614174000), o CPF/CNPJ, o telefone ou o e-mail cadastrado.`,
      };
    }
    const key = normalizePixKey(text);
    if (!isValidPixKey(key)) return { ok: false, error: `${name}: formato inválido. Use CPF ou CNPJ só com números, telefone com +55, e-mail ou chave aleatória.` };
    return { ok: true, value: key };
  }
  if (spec.path === "company.zip" && !/^\d{5}-?\d{3}$/.test(text)) return { ok: false, error: `${name}: use o formato 00000-000.` };
  return { ok: true, value: text };
}

/** Lê o que está salvo no banco e completa com os padrões; valor inválido ou ausente volta ao padrão (nunca quebra a loja). */
export function parseStoreRules(raw: unknown): StoreRules {
  const rules = clone(DEFAULT_RULES);
  if (!raw || typeof raw !== "object") return rules;
  for (const spec of RULE_FIELDS) {
    const stored = getPath(raw, spec.path);
    if (stored === undefined) continue;
    const checked = validateField(spec, stored);
    if (checked.ok && !(typeof checked.value === "string" && checked.value === "" && !spec.optional)) setPath(rules as unknown as Record<string, unknown>, spec.path, checked.value);
  }
  return rules;
}

/** Valida tudo o que veio do formulário. */
export function validateRulesInput(input: unknown): { ok: true; rules: StoreRules } | { ok: false; error: string } {
  const rules = clone(DEFAULT_RULES);
  for (const spec of RULE_FIELDS) {
    const checked = validateField(spec, getPath(input, spec.path));
    if (!checked.ok) return checked;
    setPath(rules as unknown as Record<string, unknown>, spec.path, checked.value);
  }
  if (rules.production.alertBusinessDays >= rules.production.deadlineBusinessDays) {
    return { ok: false, error: "O dia do aviso de prazo precisa ser menor que o prazo de produção." };
  }
  if (rules.automation.sendGapMaxMinutes < rules.automation.sendGapMinMinutes) {
    return { ok: false, error: "O intervalo máximo entre mensagens não pode ser menor que o mínimo." };
  }
  const unknownVariable = [...rules.quote.whatsappText.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]).find((v) => !(QUOTE_WHATSAPP_VARIABLES as readonly string[]).includes(v));
  if (unknownVariable !== undefined) {
    return { ok: false, error: `Mensagem do orçamento no WhatsApp: a variável {{${unknownVariable}}} não existe. Use {{nome}}, {{numero}}, {{total}}, {{validade}}, {{link}} ou {{economia}}.` };
  }
  const unknownChargeVariable = [...rules.finance.chargeMessage.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]).find((v) => !(CHARGE_MESSAGE_VARIABLES as readonly string[]).includes(v));
  if (unknownChargeVariable !== undefined) {
    return { ok: false, error: `Mensagem de cobrança: a variável {{${unknownChargeVariable}}} não existe. Use {{nome}}, {{pedido}} ou {{saldo}}.` };
  }
  if (!/\{\{\s*link\s*\}\}/.test(rules.quote.whatsappText)) {
    return { ok: false, error: "Mensagem do orçamento no WhatsApp: inclua {{link}}, senão o cliente não recebe o orçamento." };
  }
  if (rules.shipping.expressCost < rules.shipping.standardCost) {
    return { ok: false, error: "O frete expresso não pode custar menos que o padrão." };
  }
  if (rules.storefront.scarcityThreshold > rules.storefront.lowStockThreshold) {
    return { ok: false, error: "O selo “Últimas peças” não pode passar do limite de estoque baixo." };
  }
  return { ok: true, rules };
}

/** O que a vitrine (navegador) pode saber: tudo, menos o e-mail do dono. */
export type PublicRules = Omit<StoreRules, "owner">;
export function publicRules(rules: StoreRules): PublicRules {
  const { owner: _owner, ...rest } = rules;
  void _owner;
  return rest;
}

/* ---------- derivados usados em vários lugares ---------- */

/** "Rua X, 419, Nova Esperança, Parnamirim/RN". */
export function companyAddress(company: StoreRules["company"]) {
  return `${company.street}, ${company.neighborhood}, ${company.city}/${company.state}`;
}

/** "Fazaê 3D · CNPJ ... · Rua ... · CEP ..." (sem o CNPJ enquanto não houver). */
export function companyIdentificationLine(company: StoreRules["company"]) {
  return [company.legalName, company.cnpj ? `CNPJ ${company.cnpj}` : null, companyAddress(company), `CEP ${company.zip}`].filter(Boolean).join(" · ");
}

/** "Natal e Parnamirim" / "Natal, Parnamirim e Macaíba". */
export function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

export function localDeliveryLabels(rules: Pick<StoreRules, "localDelivery">) {
  const cities = joinNames(rules.localDelivery.cities);
  return { citiesLabel: cities, label: `Entrega em ${cities}`, eta: rules.localDelivery.etaText };
}
