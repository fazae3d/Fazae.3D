import type { ReactNode } from "react";
import { AnnouncementBar } from "@/components/announcement-bar";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { LazyCartDrawer, LazyCookieConsent } from "@/components/lazy-widgets";
import { WhatsAppFloatButton } from "@/components/whatsapp-float-button";
import { CartProvider } from "@/contexts/cart-context";
import { PixDiscountProvider } from "@/contexts/pix-discount-context";
import { MenuCategoriesProvider } from "@/contexts/menu-categories-context";
import { getAllCategories, getCategorySlugsWithVisibleProducts } from "@/lib/demo-data";
import { CATEGORIES } from "@/lib/categories";
import { publicCategories } from "@/lib/visibility";
import { withReadFallback } from "@/lib/db-fallback";
import { DEFAULT_PIX_DISCOUNT_PCT } from "@/lib/money";
import { getSettings } from "@/server/repositories/settings-repository";
import { WishlistProvider } from "@/contexts/wishlist-context";
import { BRAND_ALTERNATE_NAMES, RN_CITIES, SITE_NAME, SITE_URL } from "@/lib/site-config";
import { DEFAULT_RULES, joinNames, publicRules, type StoreRules } from "@/lib/store-rules";
import { StoreRulesProvider } from "@/contexts/store-rules-context";
import { getStoreRules } from "@/server/store-rules";
import { JsonLd } from "@/components/json-ld";

/**
 * Vitrine servida da CDN e regenerada em segundo plano a cada 1 hora (cada regeneração gasta processamento e consulta o banco).
 * As ações do painel (editar produto, estoque, categoria, regras) forçam a atualização na hora; só o estoque que baixa por
 * venda do cliente (selo "Últimas peças") pode levar até 1 hora para aparecer.
 */
export const revalidate = 3600;

/** Loja física/online com endereço e área de atendimento: ajuda o Google a mostrar a Fazaê em buscas locais ("impressão 3D Natal"). */
function organizationJsonLd(rules: StoreRules, whatsappNumber?: string) {
  const { company, localDelivery } = rules;
  return {
    "@context": "https://schema.org",
    "@type": "Store",
    "@id": STORE_ID,
    name: `${SITE_NAME} 3D`,
    alternateName: BRAND_ALTERNATE_NAMES,
    slogan: company.tagline,
    legalName: company.legalName,
    url: SITE_URL,
    logo: `${SITE_URL}/logo-email.png`,
    image: `${SITE_URL}/opengraph-image`,
    description: `Impressão 3D em ${company.city}/${company.state}, com entrega rápida em ${joinNames(localDelivery.cities)} e envio para todo o Rio Grande do Norte e o Brasil: peças prontas e sob encomenda, do funcional ao decorativo. ${company.tagline}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: company.street,
      addressLocality: company.city,
      addressRegion: company.state,
      postalCode: company.zip,
      addressCountry: "BR",
    },
    hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${company.street}, ${company.city} ${company.state}, ${company.zip}`)}`,
    areaServed: [
      ...[...new Set([...localDelivery.cities, ...RN_CITIES])].map((name) => ({ "@type": "City", name })),
      { "@type": "State", name: "Rio Grande do Norte" },
      { "@type": "Country", name: "Brasil" },
    ],
    knowsAbout: ["Impressão 3D", "Impressão 3D sob encomenda", "Modelagem 3D", "PLA", "PETG", "Chaveiros personalizados", "Brindes personalizados", "Decoração impressa em 3D"],
    currenciesAccepted: "BRL",
    paymentAccepted: "Pix, cartão de crédito, boleto",
    priceRange: "$",
    sameAs: [company.instagramUrl],
    ...(whatsappNumber && /^\d{10,15}$/.test(whatsappNumber)
      ? { telephone: `+${whatsappNumber}`, contactPoint: { "@type": "ContactPoint", contactType: "customer service", telephone: `+${whatsappNumber}`, availableLanguage: "Portuguese", areaServed: "BR", url: `https://wa.me/${whatsappNumber}` } }
      : {}),
    ...(company.cnpj ? { taxID: company.cnpj } : {}),
  };
}

/** Identificador fixo da loja nos dados estruturados: as outras páginas (cidades, site) apontam para ele. */
const STORE_ID = `${SITE_URL}/#loja`;

/** "name" + "alternateName" do site: é o que o Google usa para mostrar o nome do site no resultado e reconhecer as grafias. */
const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#site`,
  name: `${SITE_NAME} 3D`,
  alternateName: BRAND_ALTERNATE_NAMES,
  url: SITE_URL,
  inLanguage: "pt-BR",
  publisher: { "@id": STORE_ID },
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/busca?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  const rules = await getStoreRules().catch(() => DEFAULT_RULES);
  const pixDiscountPct = await withReadFallback(
    async () => (await getSettings()).pixDiscountPct ?? DEFAULT_PIX_DISCOUNT_PCT,
    DEFAULT_PIX_DISCOUNT_PCT,
  );
  const whatsappNumber = await withReadFallback(async () => (await getSettings()).whatsappNumber, undefined);
  const menuCategories = await withReadFallback(
    async () => {
      const [categories, withProducts] = await Promise.all([getAllCategories(), getCategorySlugsWithVisibleProducts()]);
      return publicCategories(categories, withProducts).map((c) => ({ slug: c.slug, label: c.name }));
    },
    CATEGORIES.map((c) => ({ slug: c.slug, label: c.label })),
  );
  return (
    <MenuCategoriesProvider categories={menuCategories}>
    <PixDiscountProvider pct={pixDiscountPct}>
    <StoreRulesProvider rules={publicRules(rules)}>
    <CartProvider>
      <WishlistProvider>
        <JsonLd data={organizationJsonLd(rules, whatsappNumber)} />
        <JsonLd data={WEBSITE_JSON_LD} />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-[0.15]"
          style={{ backgroundImage: "url(/bg-texture.webp)" }}
        />
        <div className="flex min-h-full flex-col">
          <AnnouncementBar />
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
        <LazyCartDrawer />
        <WhatsAppFloatButton />
        <LazyCookieConsent />
      </WishlistProvider>
    </CartProvider>
    </StoreRulesProvider>
    </PixDiscountProvider>
    </MenuCategoriesProvider>
  );
}
