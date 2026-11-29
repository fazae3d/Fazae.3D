import { requireAdminPage } from "@/lib/admin-page-guard";
import Link from "next/link";
import { Badge, EmptyBlock, KpiCard, Note, Section, formatDay } from "@/components/admin/finance-ui";
import { OpenInConversas } from "@/components/admin/open-in-conversas";
import { OrderPaymentControls } from "@/components/admin/order-payment-controls";
import { PaymentDueSetter } from "@/components/admin/payment-due-setter";
import { withReadFallback } from "@/lib/db-fallback";
import { CHANNEL_LABELS } from "@/lib/channels";
import { formatPrice } from "@/lib/format";
import { round2 } from "@/lib/money";
import { awaitingOnlineRows, chargeMessageText, quotePipeline, receivableRows, sumBalance, type ReceivableRow } from "@/lib/receivables";
import { loadFinanceData } from "@/server/finance-data";
import { getAllConsigneesWithSummary } from "@/server/repositories/consignment-repository";
import { getAllQuotes } from "@/server/repositories/quote-repository";

export default async function ReceivablesPage() {
  await requireAdminPage();
  const d = await loadFinanceData();
  const { today, finance } = d;
  const [quotes, consignees] = await Promise.all([withReadFallback(() => getAllQuotes(), []), withReadFallback(() => getAllConsigneesWithSummary(), [])]);

  const rows = receivableRows(d.orders, today, finance.receivableLateDays);
  const late = rows.filter((r) => r.late);
  const awaiting = awaitingOnlineRows(d.orders, today, finance.receivableLateDays);
  const pipeline = quotePipeline(quotes, today);
  const pipelineOpen = pipeline.filter((q) => !q.expired);
  const consigned = consignees.filter((c) => c.totalValueOpen > 0);
  const consignedTotal = round2(consigned.reduce((sum, c) => sum + c.totalValueOpen, 0));

  return (
    <div>
      <h1 className="font-display mb-2 text-2xl sm:text-3xl">A receber</h1>
      <p className="mb-6 max-w-2xl text-sm text-graphite">
        O dinheiro que ainda vai entrar: saldos de pedidos lançados no painel, pedidos do site esperando pagamento, orçamentos em negociação e o que está em consignação.
      </p>

      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="Saldo em pedidos" value={formatPrice(sumBalance(rows))} sublabel={`${rows.length} pedido(s) com saldo em aberto`} />
        <KpiCard label={`Parado há ${finance.receivableLateDays}+ dias`} value={formatPrice(sumBalance(late))} tone={late.length > 0 ? "warning" : "neutral"} sublabel={`${late.length} pedido(s)`} />
        <KpiCard label="Em negociação" value={formatPrice(round2(pipelineOpen.reduce((s, q) => s + q.total, 0)))} sublabel={`${pipelineOpen.length} orçamento(s) enviado(s), ainda fora do caixa`} />
        <KpiCard label="Em consignação" value={formatPrice(consignedTotal)} sublabel={consigned.length > 0 ? `com ${consigned.length} lojista(s), a acertar` : "Nada com lojistas"} />
      </div>

      <Section title="Pedidos com saldo" hint="Vendas lançadas no painel que ainda não foram pagas por completo. Registre o recebimento aqui mesmo.">
        {rows.length === 0 ? (
          <EmptyBlock title="Nenhum pedido com saldo em aberto">Quando uma venda for lançada com sinal ou sem pagamento, o saldo aparece aqui.</EmptyBlock>
        ) : (
          <ul className="divide-y divide-mist border-y border-mist">
            {rows.map((row) => (
              <ReceivableItem key={row.orderId} row={row} template={finance.chargeMessage} today={today} />
            ))}
          </ul>
        )}
        <Note>
          O texto do botão Cobrar fica em Configurações, Regras da loja, Finanças. Ele só abre a conversa com a mensagem pronta, nada é enviado até você apertar Enviar. Com a data de pagamento combinada, o pedido só aparece como parado depois dela e entra na previsão do Caixa.
        </Note>
      </Section>

      {awaiting.length > 0 ? (
        <Section title="Aguardando pagamento no site" hint="Pedidos feitos na loja virtual (Pix ou boleto gerado) que ainda não foram pagos. Se não pagarem a tempo, o pedido expira sozinho.">
          <ul className="divide-y divide-mist border-y border-mist">
            {awaiting.map((row) => (
              <li key={row.orderId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p>
                    <Link href={`/admin/pedidos?q=${encodeURIComponent(row.orderId)}`} className="text-ink hover:underline">
                      {row.orderId}
                    </Link>
                    {row.customerName ? <span className="text-graphite"> · {row.customerName}</span> : null}
                  </p>
                  <p className="text-xs text-graphite">Feito em {formatDay(row.day)}, há {row.ageDays} dia(s)</p>
                </div>
                <span className="font-medium">{formatPrice(row.balance)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Orçamentos em negociação" hint="Orçamentos enviados e ainda sem resposta. É dinheiro possível, não conta no caixa nem na previsão até virar pedido.">
        {pipeline.length === 0 ? (
          <EmptyBlock title="Nenhum orçamento esperando resposta" />
        ) : (
          <ul className="divide-y divide-mist border-y border-mist">
            {pipeline.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p>
                    <Link href={`/admin/orcamentos/${q.id}`} className="text-ink hover:underline">
                      Orçamento {q.number}
                    </Link>
                    <span className="text-graphite"> · {q.customerName}</span>
                  </p>
                  <p className="text-xs text-graphite">{q.expired ? `Venceu em ${formatDay(q.validUntil)}` : q.daysLeft === 0 ? "Vence hoje" : `Vale até ${formatDay(q.validUntil)}, mais ${q.daysLeft} dia(s)`}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {q.expired ? <Badge tone="danger">Vencido</Badge> : q.daysLeft <= 3 ? <Badge tone="warning">Vence logo</Badge> : null}
                  <span className="font-medium">{formatPrice(q.total)}</span>
                  <OpenInConversas phone={q.customerPhone} name={q.customerName} className="rounded-lg border border-mist px-3 py-1.5 text-xs transition-colors hover:border-petrol hover:text-petrol">
                    Chamar no Conversas
                  </OpenInConversas>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {consigned.length > 0 ? (
        <Section title="Consignação a acertar" hint="Peças deixadas com lojistas que ainda não foram pagas. O dinheiro entra quando você registra o acerto.">
          <ul className="divide-y divide-mist border-y border-mist">
            {consigned.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/admin/consignacao/${c.id}`} className="text-ink hover:underline">
                    {c.name}
                  </Link>
                  <p className="text-xs text-graphite">
                    {c.totalItems} peça(s) deixada(s){c.nextVisitDate ? ` · próxima visita em ${formatDay(c.nextVisitDate.slice(0, 10))}` : " · sem visita marcada"}
                  </p>
                </div>
                <span className="font-medium">{formatPrice(c.totalValueOpen)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

function ReceivableItem({ row, template, today }: { row: ReceivableRow; template: string; today: string }) {
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p>
            <Link href={`/admin/pedidos?q=${encodeURIComponent(row.orderId)}`} className="text-ink hover:underline">
              {row.orderId}
            </Link>
            {row.customerName ? <span className="text-graphite"> · {row.customerName}</span> : null}
          </p>
          <p className="text-xs text-graphite">
            {CHANNEL_LABELS[row.channel]} · lançado em {formatDay(row.day)}, há {row.ageDays} dia(s) · total {formatPrice(row.total)}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {row.late ? <Badge tone="warning">{row.dueDay ? "Passou da data combinada" : "Parado"}</Badge> : null}
          <span className="font-display text-lg">{formatPrice(row.balance)}</span>
          <OpenInConversas
            phone={row.customerPhone}
            name={row.customerName}
            text={chargeMessageText(template, { name: row.customerName, orderId: row.orderId, balance: row.balance })}
            className="rounded-lg border border-mist px-3 py-1.5 text-xs transition-colors hover:border-petrol hover:text-petrol"
          >
            Cobrar no Conversas
          </OpenInConversas>
        </div>
      </div>
      <OrderPaymentControls id={row.orderId} total={row.total} received={row.received} />
      <div className="mt-2">
        <PaymentDueSetter orderId={row.orderId} value={row.dueDay} today={today} />
      </div>
    </li>
  );
}
