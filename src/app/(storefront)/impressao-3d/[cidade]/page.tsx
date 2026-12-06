import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/breadcrumb";
import { ButtonLink } from "@/components/button";
import { JsonLd } from "@/components/json-ld";
import { withReadFallback } from "@/lib/db-fallback";
import { formatPrice } from "@/lib/format";
import { getLocalDeliveryRules } from "@/lib/local-delivery";
import { FALLBACK_SETTINGS } from "@/lib/settings-fallback";
import { companyAddress } from "@/lib/store-rules";
import { getSettings } from "@/server/repositories/settings-repository";
import { RN_CITIES, SITE_URL } from "@/lib/site-config";

/** "city" = cidade com entrega local; "state" = página do Rio Grande do Norte inteiro (entrega pelos Correios fora da região). */
type City = { slug: string; name: string; kind: "city" | "state"; place: string; intro: string; areas: string[]; areasLabel: string };

const CITIES: City[] = [
  {
    slug: "parnamirim",
    name: "Parnamirim",
    kind: "city",
    place: "Parnamirim/RN",
    intro: "A Fazaê 3D fica em Parnamirim: as peças são produzidas aqui, com impressoras próprias, e a entrega na cidade é rápida.",
    areas: ["Nova Esperança", "Nova Parnamirim", "Centro", "Emaús", "Cohabinal", "Monte Castelo", "Santa Tereza", "Passagem de Areia", "Rosa dos Ventos", "Parque das Nações", "Pium", "Cotovelo", "Pirangi"],
    areasLabel: "Bairros e praias atendidos em Parnamirim",
  },
  {
    slug: "natal",
    name: "Natal",
    kind: "city",
    place: "Natal/RN",
    intro: "Atendemos Natal com entrega rápida: você compra online e recebe em casa, sem esperar o envio pelos Correios. A loja fica em Parnamirim, ao lado de Natal.",
    areas: ["Ponta Negra", "Capim Macio", "Lagoa Nova", "Candelária", "Neópolis", "Pitimbu", "Nova Descoberta", "Tirol", "Petrópolis", "Alecrim", "Lagoa Seca", "Cidade Alta", "Zona Norte"],
    areasLabel: "Bairros atendidos em Natal",
  },
  {
    slug: "rio-grande-do-norte",
    name: "Rio Grande do Norte",
    kind: "state",
    place: "Rio Grande do Norte",
    intro: "A Fazaê 3D é uma loja de impressão 3D potiguar, com produção própria em Parnamirim, na Grande Natal. Atendemos todo o Rio Grande do Norte: entrega rápida em Natal e Parnamirim e envio para as demais cidades do estado.",
    areas: RN_CITIES,
    areasLabel: "Cidades do RN que a gente atende",
  },
];

const inPlace = (city: City) => (city.kind === "state" ? `no ${city.name}` : `em ${city.place}`);

export function generateStaticParams() {
  return CITIES.map((c) => ({ cidade: c.slug }));
}

type CityParams = { params: Promise<{ cidade: string }> };

export async function generateMetadata({ params }: CityParams): Promise<Metadata> {
  const { cidade } = await params;
  const city = CITIES.find((c) => c.slug === cidade);
  if (!city) return {};
  if (city.kind === "state") {
    return pageMeta({
      title: "Impressão 3D no Rio Grande do Norte (RN): peças prontas e sob encomenda",
      description: "Impressão 3D no RN com a Fazaê 3D, de Parnamirim: chaveiros, brindes, decoração e peças sob encomenda. Entrega rápida na Grande Natal e envio para todo o estado.",
      path: `/impressao-3d/${city.slug}`,
    });
  }
  return pageMeta({
    title: `Impressão 3D em ${city.place}: peças prontas e sob encomenda`,
    description: `Impressão 3D em ${city.place} com a Fazaê 3D: chaveiros, brindes, decoração e peças personalizadas. Entrega em até 48h, orçamento sob encomenda e Pix, cartão ou boleto.`,
    path: `/impressao-3d/${city.slug}`,
  });
}

/** "Entrega em até 48h" vira "em até 48h" para entrar no meio de uma frase. */
function deliveryEta(eta: string) {
  return eta.replace(/^entrega\s+/i, "");
}

export default async function LocalLandingPage({ params }: CityParams) {
  const { cidade } = await params;
  const city = CITIES.find((c) => c.slug === cidade);
  if (!city) notFound();

  const settings = await withReadFallback(() => getSettings(), { ...FALLBACK_SETTINGS, whatsappNumber: "" });
  const rules = getLocalDeliveryRules(settings);
  const others = CITIES.filter((c) => c.slug !== city.slug);
  const address = companyAddress(settings.rules.company);
  const localDelivery = `Em ${rules.citiesLabel} entregamos ${deliveryEta(rules.eta)}. O frete é ${formatPrice(rules.fee)} e fica grátis em compras a partir de ${formatPrice(rules.threshold)}.`;

  const faq = [
    city.kind === "state"
      ? {
          q: "Vocês entregam em todo o Rio Grande do Norte?",
          a: `Sim. ${localDelivery} Para Mossoró, Caicó, Macaíba, São Gonçalo do Amarante e as demais cidades do RN, enviamos pelos Correios ou transportadora, com frete calculado no carrinho.`,
        }
      : { q: `Vocês fazem entrega em ${city.name}?`, a: `Sim. ${localDelivery}` },
    {
      q: "Onde fica a Fazaê 3D?",
      a: `A Fazaê 3D fica em ${address}. A compra é feita pelo site e o atendimento é pelo WhatsApp.`,
    },
    {
      q: "Dá para pedir uma peça personalizada?",
      a: "Dá. Você conta a ideia, o tamanho, a cor e a quantidade, e a gente envia um orçamento. A peça é produzida só depois que você aprova.",
    },
    {
      q: "Quais formas de pagamento vocês aceitam?",
      a: "Pix, cartão de crédito parcelado e boleto, processados pelo Mercado Pago.",
    },
  ];

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      {/* O serviço de impressão 3D neste lugar, ligado à loja (o "@id" é o da loja nos dados do layout). */}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: `Impressão 3D ${inPlace(city)}`,
          serviceType: "Impressão 3D",
          url: `${SITE_URL}/impressao-3d/${city.slug}`,
          provider: { "@id": `${SITE_URL}/#loja` },
          areaServed:
            city.kind === "state"
              ? [{ "@type": "State", name: "Rio Grande do Norte" }, ...city.areas.map((name) => ({ "@type": "City", name }))]
              : { "@type": "City", name: city.name, containedInPlace: { "@type": "State", name: "Rio Grande do Norte" } },
        }}
      />
      <Breadcrumb items={[{ label: "Início", href: "/" }, { label: `Impressão 3D ${inPlace(city)}` }]} />
      <h1 className="font-display mb-6 text-3xl sm:text-4xl">Impressão 3D {inPlace(city)}: peças prontas e sob encomenda</h1>

      <div className="space-y-8 text-graphite">
        <section>
          <p className="leading-relaxed">
            A Fazaê 3D produz chaveiros, itens de decoração, peças geek e utilidades impressas em 3D, com impressoras próprias. {city.intro}
          </p>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">O que você encontra</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <Link href="/loja" className="text-petrol hover:underline">
                Peças prontas
              </Link>
              : chaveiros, decoração, itens geek e utilidades, com envio rápido.
            </li>
            <li>
              <Link href="/personalizado" className="text-petrol hover:underline">
                Peças sob encomenda
              </Link>
              : você escolhe o tema, o tamanho e a cor, e a gente cria do seu jeito.
            </li>
            <li>
              Presentes e lembrancinhas para aniversários, eventos e empresas (veja nossas{" "}
              <Link href="/guias/presentes-personalizados-em-3d" className="text-petrol hover:underline">
                ideias de presentes personalizados
              </Link>
              ).
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">Entrega {inPlace(city)}</h2>
          <p className="leading-relaxed">
            Em {rules.citiesLabel} a gente entrega {deliveryEta(rules.eta)}. O frete é de {formatPrice(rules.fee)} e fica{" "}
            <strong className="text-paper">grátis em compras a partir de {formatPrice(rules.threshold)}</strong>.{" "}
            {city.kind === "state" ? "Para as demais cidades do RN e o resto do Brasil" : "Para o resto do RN e do Brasil"}, enviamos pelos
            Correios e transportadoras, com frete calculado no checkout.
          </p>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">{city.areasLabel}</h2>
          <p className="leading-relaxed">{city.areas.join(", ")}.</p>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">O que dá para imprimir em 3D</h2>
          <p className="leading-relaxed">
            Chaveiros personalizados, brindes para empresas e eventos, lembrancinhas de aniversário, artigos de decoração, vasos, suportes,
            organizadores, peças de reposição, miniaturas e itens geek. Se a peça cabe na impressora, a gente estuda o projeto e envia um
            orçamento.
          </p>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">Materiais</h2>
          <p className="leading-relaxed">
            Trabalhamos com materiais como PLA e PETG. Não sabe qual escolher? Leia o guia{" "}
            <Link href="/guias/pla-ou-petg-qual-material-escolher" className="text-petrol hover:underline">
              PLA ou PETG: qual material escolher
            </Link>{" "}
            ou conte para a gente onde a peça vai ser usada.
          </p>
        </section>

        <section>
          <h2 className="font-display mb-3 text-xl text-paper">Perguntas frequentes</h2>
          <dl className="space-y-4">
            {faq.map((f) => (
              <div key={f.q}>
                <dt className="text-paper">{f.q}</dt>
                <dd className="mt-1">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="border border-paper/10 bg-mist p-6">
          <p className="mb-4 text-paper/85">
            A Fazaê 3D fica em {address}. Conte sua ideia e receba um orçamento, ou comece pelo catálogo.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/personalizado" variant="primary">
              Fazer orçamento
            </ButtonLink>
            <ButtonLink href="/loja" variant="secondary">
              Ver produtos
            </ButtonLink>
          </div>
        </section>

        <p className="text-sm">
          Também atendemos:{" "}
          {others.map((o, i) => (
            <span key={o.slug}>
              {i > 0 ? " e " : null}
              <Link href={`/impressao-3d/${o.slug}`} className="text-petrol hover:underline">
                impressão 3D {inPlace(o)}
              </Link>
            </span>
          ))}
          .
        </p>
      </div>
    </div>
  );
}
