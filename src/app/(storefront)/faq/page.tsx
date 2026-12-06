import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { Accordion } from "@/components/accordion";
import { Breadcrumb } from "@/components/breadcrumb";
import { JsonLd } from "@/components/json-ld";
import { getStoreRules } from "@/server/store-rules";
import { companyAddress, joinNames, type StoreRules } from "@/lib/store-rules";

export const metadata: Metadata = pageMeta({
  title: "Perguntas frequentes",
  description: "Onde fica a Fazaê 3D, se atende Natal, Parnamirim e todo o RN, prazos, pagamento, peças sob encomenda e trocas. Veja as respostas.",
  path: "/faq",
});

function buildFaqItems(returnDays: number, rules: StoreRules) {
  const address = `${companyAddress(rules.company)}, CEP ${rules.company.zip}`;
  const localCities = joinNames(rules.localDelivery.cities);
  return [
  {
    title: "Onde fica a Fazaê 3D?",
    plainAnswer: `A Fazaê 3D fica em ${address}. As peças são impressas ali mesmo, com impressoras próprias. A compra é feita pelo site e o atendimento é pelo WhatsApp.`,
    content: `A Fazaê 3D fica em ${address}. As peças são impressas ali mesmo, com impressoras próprias. A compra é feita pelo site e o atendimento é pelo WhatsApp.`,
  },
  {
    title: "Vocês fazem impressão 3D em Natal, Parnamirim e no resto do RN?",
    plainAnswer: `Sim. Em ${localCities} a entrega é rápida, feita pela própria loja. Para as demais cidades do Rio Grande do Norte, como Mossoró, Caicó, Macaíba e São Gonçalo do Amarante, e para todo o Brasil, enviamos pelos Correios ou transportadora.`,
    content: (
      <>
        Sim. Em {localCities} a entrega é rápida, feita pela própria loja. Para as demais cidades do Rio Grande do Norte, como Mossoró,
        Caicó, Macaíba e São Gonçalo do Amarante, e para todo o Brasil, enviamos pelos Correios ou transportadora. Veja{" "}
        <Link href="/impressao-3d/rio-grande-do-norte" className="text-petrol hover:underline">
          impressão 3D no RN
        </Link>
        .
      </>
    ),
  },
  {
    title: "Fazaê, Fazae, Faz aê ou Fazaí 3D: é a mesma loja?",
    plainAnswer:
      "É. O nome certo é Fazaê 3D, de \"faz aê\", mas muita gente procura como Fazae 3D, Faz aê 3D, Fazaí 3D ou Fazai 3D. O site oficial é fazae3d.com.br e o Instagram é @fazae.3d.",
    content:
      "É. O nome certo é Fazaê 3D, de \"faz aê\", mas muita gente procura como Fazae 3D, Faz aê 3D, Fazaí 3D ou Fazai 3D. O site oficial é fazae3d.com.br e o Instagram é @fazae.3d.",
  },
  {
    title: "Vocês fabricam as peças ou revendem?",
    plainAnswer:
      "A Fazaê imprime cada peça aqui, com impressoras 3D próprias. Não revendemos produtos de terceiros.",
    content:
      "A Fazaê imprime cada peça aqui, com impressoras 3D próprias. Não revendemos produtos de terceiros.",
  },
  {
    title: "Qual a diferença entre pronta entrega e sob encomenda?",
    plainAnswer:
      "Peças de pronta entrega já existem em estoque e enviamos assim que o pagamento é aprovado. Peças sob encomenda são impressas especialmente para você, com material, cor e prazo combinados pelo WhatsApp.",
    content: (
      <>
        Peças de <strong>pronta entrega</strong> já existem em estoque e enviamos assim que o pagamento é
        aprovado. Peças <strong>sob encomenda</strong> são impressas especialmente para você. Conte pra gente o
        que precisa em{" "}
        <Link href="/personalizado" className="text-petrol hover:underline">
          Fazer orçamento
        </Link>
        .
      </>
    ),
  },
  {
    title: "Quais formas de pagamento são aceitas?",
    plainAnswer: "PIX, cartão de crédito parcelado e boleto, processados com segurança pelo Mercado Pago.",
    content: "PIX, cartão de crédito parcelado e boleto, processados com segurança pelo Mercado Pago.",
  },
  {
    title: "Qual o prazo de entrega?",
    plainAnswer:
      "Peças prontas: enviamos em até 2 dias úteis após a confirmação do pagamento. Peças sob encomenda: o prazo de produção varia por peça e é combinado com você no orçamento.",
    content:
      "Peças prontas: enviamos em até 2 dias úteis após a confirmação do pagamento. Peças sob encomenda: o prazo de produção varia por peça e é combinado com você no orçamento.",
  },
  {
    title: "Como funcionam trocas e devoluções?",
    plainAnswer:
      `Peças prontas têm até ${returnDays} dias após o recebimento para troca ou devolução. Peças sob encomenda não têm direito de arrependimento, mas continuam cobertas por defeito de fabricação. Veja os detalhes na página de Trocas e devoluções.`,
    content: (
      <>
        Peças prontas têm até {returnDays} dias após o recebimento para troca ou devolução. Peças sob encomenda não têm
        direito de arrependimento, mas continuam cobertas por defeito de fabricação. Veja os detalhes em{" "}
        <Link href="/trocas-e-devolucoes" className="text-petrol hover:underline">
          Trocas e devoluções
        </Link>
        .
      </>
    ),
  },
  {
    title: "Preciso criar conta para comprar?",
    plainAnswer:
      "Não. Você pode finalizar a compra como convidado, informando apenas seu e-mail. Criar uma conta é opcional e permite acompanhar pedidos e salvar endereços com mais facilidade.",
    content:
      "Não. Você pode finalizar a compra como convidado, informando apenas seu e-mail. Criar uma conta é opcional e permite acompanhar pedidos e salvar endereços com mais facilidade.",
  },
  {
    title: "Como acompanho meu pedido?",
    plainAnswer: "Acesse Meus pedidos na sua conta ou use o número do pedido na página de Rastreamento.",
    content: (
      <>
        Acesse{" "}
        <Link href="/conta/pedidos" className="text-petrol hover:underline">
          Meus pedidos
        </Link>{" "}
        ou use o número do pedido em{" "}
        <Link href="/rastreamento" className="text-petrol hover:underline">
          Rastreamento
        </Link>
        .
      </>
    ),
  },
  {
    title: "Quero uma peça que não está no catálogo. Dá pra imprimir?",
    plainAnswer:
      "Sim! Descreva o que você quer na página de Fazer orçamento (material, cor, tamanho e referências) e a gente conversa pelo WhatsApp sobre prazo e valor.",
    content: (
      <>
        Sim! Descreva o que você quer na página de{" "}
        <Link href="/personalizado" className="text-petrol hover:underline">
          Fazer orçamento
        </Link>{" "}
        (material, cor, tamanho e referências) e a gente conversa pelo WhatsApp sobre prazo e valor.
      </>
    ),
  },
];
}

export default async function FaqPage() {
  const rules = await getStoreRules();
  const faqItems = buildFaqItems(rules.storefront.returnDays, rules);
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.title,
      acceptedAnswer: { "@type": "Answer", text: item.plainAnswer },
    })),
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={faqJsonLd} />
      <Breadcrumb items={[{ label: "Início", href: "/" }, { label: "FAQ" }]} />
      <h1 className="font-display mb-10 text-3xl sm:text-4xl">Perguntas frequentes</h1>
      <Accordion items={faqItems} defaultOpenIndex={-1} />
    </div>
  );
}
