import type { Product } from "@/lib/types";

/** What's actually held in the store, categoryName is never persisted, only joined in at read time (see product-repository.ts). */
export type StoredProduct = Omit<Product, "categoryName">;

export type Address = {
  id: string;
  label: string;
  recipient: string;
  cpf: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
};

export type UserRole = "customer" | "admin";

export type DemoUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  addresses: Address[];
  resetToken?: string;
  resetTokenExpiresAt?: string;
  /** False/absent until the person proves they own the e-mail. */
  emailVerified?: boolean;
};

export type OrderStatus =
  | "Pedido recebido"
  | "Pagamento aprovado"
  | "Em preparação"
  | "Enviado"
  | "Em trânsito"
  | "Entregue"
  | "Cancelado";

export type PaymentMethod = "pix" | "cartao" | "boleto";

/** Raw Mercado Pago payment status, "pending"/"in_process" until a webhook (Pix/boleto) or the initial response (cartão) confirms it. */
export type PaymentStatus =
  | "pending"
  | "approved"
  | "authorized"
  | "in_process"
  | "in_mediation"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "charged_back";

export type SaleChannel = "online" | "presencial" | "whatsapp" | "mercado_livre" | "shopee" | "tiktok_shop";

export type ProductionStage = "nao_aplicavel" | "inicio" | "em_producao" | "finalizado";

export type OrderItem = {
  productSlug: string;
  name: string;
  categoryName: string;
  material: string;
  color: string;
  quantity: number;
  price: number;
  /** Escala escolhida (ex.: "1:64"), quando o produto tem opções de escala. */
  scale?: string;
};

export type Order = {
  id: string;
  createdAt: string;
  channel: SaleChannel;
  /** Set when this order originated from a CustomOrderRequest closed manually by the admin. */
  originRequestId?: string;
  /** Present for online orders (checkout requires it); absent for manual sales, which use customerName/customerPhone instead. */
  userEmail?: string;
  customerName?: string;
  customerPhone?: string;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  /** Label of the delivery option the customer picked (e.g. "Entrega própria (Motoboy)"). Absent on older orders and manual sales. */
  shippingMethod?: string;
  discount: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethod;
  /** Raw gateway status, distinct from `status` (the order's own fulfillment status). Defaults to "pending". */
  paymentStatus?: PaymentStatus;
  /** Mercado Pago payment id, set for online orders, used to reconcile the webhook with this order. */
  mpPaymentId?: string;
  /** Only online orders (delivered) have a shipping address; manual sales don't. */
  address?: Address;
  status: OrderStatus;
  tracking?: string;
  /** Defaults to "nao_aplicavel", always set explicitly by addOrder(), never trusted from the caller. */
  productionStage?: ProductionStage;
  productionDeadline?: string;
  /** Sinal já recebido, saldo a receber é calculado (total - depositAmount), não armazenado. Defaults to 0. */
  depositAmount?: number;
  /** Dia combinado com o cliente para pagar o saldo (AAAA-MM-DD). */
  paymentDueDate?: string;
  /** Quando a pesquisa de avaliação foi marcada como enviada por fora do sistema. */
  reviewSentAt?: string;
  /** Fotos do produto pronto (caminhos no armazenamento), anexadas na Produção para mandar ao cliente. Vazio = sem foto. */
  readyPhotoPaths?: string[];
  /** Quando foi marcado como entregue (preenchido a partir da entrega automática do pós-venda). */
  deliveredAt?: string;
  /** True when checkout already deducted stock for this order, so cancelling it must give the stock back. */
  stockReserved?: boolean;
  /** Taxa do Mercado Pago deste pedido (valor pago menos o líquido recebido). Ausente em pedidos antigos e vendas manuais. */
  paymentFee?: number;
  /** Pedido interno, sem valor financeiro (pessoal ou protótipo para cliente). Ausente = venda. */
  internalKind?: InternalOrderKind;
};

export type InternalOrderKind = "pessoal" | "prototipo";

export const INTERNAL_KIND_LABELS: Record<InternalOrderKind, string> = { pessoal: "Interno pessoal", prototipo: "Protótipo para cliente" };

export type CouponType = "percentual" | "fixo" | "frete-gratis";

export type Coupon = {
  code: string;
  type: CouponType;
  value: number;
  minSubtotal?: number;
  usageLimit?: number;
  usageCount: number;
  active: boolean;
};

export type StoreSettings = {
  freeShippingThreshold: number;
  whatsappNumber: string;
  whatsappMessageTemplate?: string;
  customOrderIntroText?: string;
  /** CEP de onde a loja envia, usado como origem na cotação de frete real (Melhor Envio). */
  originCep?: string;
  /** Pré-preenchem a calculadora de precificação, nunca gravados automaticamente no produto. */
  defaultProfitMarginPct?: number;
  averageFailureRatePct?: number;
  printerCostPerHour?: number;
  energyCostPerHour?: number;
  defaultMaterialCostPerGram?: number;
  /** Entrega própria (motoboy) em Natal/Parnamirim: grátis a partir do threshold, senão cobra a taxa. Ausentes = defaults de lib/local-delivery. */
  localDeliveryThreshold?: number;
  localDeliveryFee?: number;
  /** Desconto (%) exibido como preço "no Pix". Ausente = DEFAULT_PIX_DISCOUNT_PCT de lib/money. */
  pixDiscountPct?: number;
  /** Taxas dos marketplaces (comissão % e taxa fixa por unidade), usadas para estimar a taxa ao lançar uma venda de marketplace. */
  channelFees?: import("@/lib/channels").ChannelFees;
  /** Meta de faturamento mensal (R$); 0 ou ausente = sem meta. */
  monthlyGoal?: number;
  /** Saldo em conta informado pelo dono e o dia (AAAA-MM-DD) a que ele se refere; sem data = "Em caixa" ainda não configurado. */
  cashBalance?: number;
  cashBalanceDate?: string;
  /** Instante exato do saldo (ISO): o que aconteceu antes dele já está no saldo; só conta o que veio depois. */
  cashBalanceAt?: string;
  /** Regras da loja (sempre completas: o que não foi editado vem do padrão). Ver lib/store-rules. */
  rules: import("@/lib/store-rules").StoreRules;
};

/** Custo extra nomeado e reutilizável (argola, ímã, embalagem...), somado ad-hoc na calculadora de precificação. */
export type AdditionalCost = {
  id: string;
  name: string;
  value: number;
};

/**
 * "equipamento" é investimento (capex), entra no payback, não no DRE operacional.
 * "material" cobre insumos/matéria-prima; "embalagem" e "operacional" são despesa recorrente.
 */
export type ExpenseCategory = "equipamento" | "material" | "embalagem" | "operacional";

/** Registro de compra/gasto real, base do módulo Finanças. */
export type Expense = {
  id: string;
  description: string;
  category: ExpenseCategory;
  quantity?: number;
  unitValue?: number;
  totalValue: number;
  purchaseDate: string;
  notes?: string;
  /** Quantas parcelas no cartão (1 ou ausente = à vista) e o vencimento da primeira (AAAA-MM-DD; ausente = dia da compra). */
  installments?: number;
  firstDueDate?: string;
  /** Parcelas pagas antes do vencimento: número da parcela → dia (AAAA-MM-DD) em que saiu do caixa. */
  paidInstallments?: Record<string, string>;
  /** Quando cada parcela foi marcada como paga (data e hora), para saber se veio antes ou depois do saldo informado em Em caixa. */
  paidInstallmentsAt?: Record<string, string>;
  /** Como foi pago (pix, dinheiro, debito ou cartao) e, no cartão, qual. */
  paymentMethod?: string;
  cardName?: string;
  /** Valor real de parcelas ajustadas (juros): número da parcela → valor. */
  installmentAmounts?: Record<string, number>;
  /** Categoria detalhada (Finanças, Cadastros); `category` guarda o grupo do resultado dela. */
  categoryId?: string;
  createdAt: string;
};

/** "Insumo", raw material/supply consumed to produce pieces. */
export type RawMaterial = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  costPerUnit: number;
  minStock?: number;
  createdAt: string;
};

/** "BOM": how much of a raw material one unit of a product consumes. */
export type ProductMaterialUsage = {
  id: string;
  productSlug: string;
  rawMaterialId: string;
  quantity: number;
};

export type ProductMaterialUsageWithMaterial = ProductMaterialUsage & {
  rawMaterialName: string;
  rawMaterialUnit: string;
  rawMaterialCostPerUnit: number;
};

/** CRM record, independent of login (User), covers WhatsApp/presencial customers too. */
export type Customer = {
  id: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  tags: string[];
  createdAt: string;
  /** Como o cliente conheceu a loja (lib/customer-source); vazio = não informado. */
  source?: string;
  /** Último lembrete de reativação enviado pelo painel. */
  lastReminderAt?: string;
};

/** Customer plus aggregates computed in one pass over Order, avoids N+1 queries on the list page. */
export type CustomerWithStats = Customer & { orderCount: number; totalSpent: number };

/** Product review, only created by someone with a delivered order containing that product. */
export type Review = {
  id: string;
  productSlug: string;
  orderId: string;
  authorName: string;
  rating: number;
  text?: string;
  hidden: boolean;
  createdAt: string;
};

export type ReviewStats = { average: number; count: number };

/** Lojista/revendedor que recebe peças em consignação. */
export type Consignee = {
  id: string;
  name: string;
  document: string;
  phone: string;
  email?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  zip?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
};

/** Consignee plus aggregates over its ConsignmentItem rows, avoids N+1 queries on the list page. */
export type ConsigneeWithSummary = Consignee & {
  totalItems: number;
  totalValueOpen: number;
  nextVisitDate?: string;
};

/** Saldo atual de um produto com um lojista, quantidade e preço combinados, atualizados a cada entrega/venda/devolução. */
export type ConsignmentItem = {
  id: string;
  consigneeId: string;
  productSlug: string;
  consignedPrice: number;
  quantity: number;
  createdAt: string;
  updatedAt: string;
};

export type ConsignmentItemWithProduct = ConsignmentItem & { productName: string };

/** Registro de visita ao lojista, histórico de acerto e agenda. */
export type ConsignmentVisit = {
  id: string;
  consigneeId: string;
  visitDate: string;
  nextVisitDate?: string;
  amountCollected: number;
  notes?: string;
  createdAt: string;
};

export type ConsigneeDetail = {
  consignee: Consignee;
  items: ConsignmentItemWithProduct[];
  visits: ConsignmentVisit[];
};

/** Snapshot of a cart someone left without finishing checkout, see AbandonedCart in schema.prisma. */
export type AbandonedCart = {
  id: string;
  email: string;
  name?: string;
  items: OrderItem[];
  subtotal: number;
  createdAt: string;
  updatedAt: string;
  remindedAt?: string;
  /** Quantos lembretes já foram enviados (0, 1 ou 2). */
  reminderCount?: number;
};

/** Item de produção sem pedido associado, ver ProductionItem em schema.prisma. */
export type ProductionItem = {
  /** Unidades já somadas ao estoque do produto quando o item foi finalizado. */
  stockAddedQty: number;
  id: string;
  productSlug?: string;
  description: string;
  quantity: number;
  stage: ProductionStage;
  deadline?: string;
  notes?: string;
  /** Quando a pesquisa de avaliação foi marcada como enviada. */
  reviewSentAt?: string;
  createdAt: string;
  updatedAt: string;
};
