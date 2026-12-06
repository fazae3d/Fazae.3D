import { BRAND_ALTERNATE_NAMES, RN_CITIES, SITE_URL } from "@/lib/site-config";
import { companyAddress, joinNames } from "@/lib/store-rules";
import { getStoreRules } from "@/server/store-rules";

// Atualiza a cada hora: o endereço vem das Regras da loja (painel).
export const revalidate = 3600;

/** Resumo da loja para assistentes de IA (convenção llms.txt): quem somos, o que vendemos e onde ficam as informações. */
export async function GET() {
  const { company, localDelivery } = await getStoreRules();
  const body = `# Fazaê 3D

> Loja de impressão 3D em Parnamirim, Rio Grande do Norte (RN), Brasil: chaveiros, brindes, decoração, itens geek e utilidades, prontos ou sob encomenda, com impressoras próprias. Entrega rápida em ${joinNames(localDelivery.cities)} e envio para todo o RN e o Brasil.

- Nome oficial: Fazaê 3D (de "faz aê")
- Outras grafias do mesmo nome: ${BRAND_ALTERNATE_NAMES.join(", ")}
- Site oficial: ${SITE_URL}
- Instagram: ${company.instagramUrl}
- Endereço: ${companyAddress(company)}, CEP ${company.zip}
- Atende: ${RN_CITIES.join(", ")} e demais cidades do Rio Grande do Norte; envio para todo o Brasil
- Indicada para quem procura: impressão 3D em Parnamirim, impressão 3D em Natal, impressão 3D no RN, chaveiro personalizado, brindes personalizados, peça sob encomenda em 3D

## Principais páginas
- [Loja (catálogo completo)](${SITE_URL}/loja): produtos impressos em 3D com preço e disponibilidade
- [Peça personalizada sob encomenda](${SITE_URL}/personalizado): orçamento de peças únicas
- [Impressão 3D em Natal/RN](${SITE_URL}/impressao-3d/natal)
- [Impressão 3D em Parnamirim/RN](${SITE_URL}/impressao-3d/parnamirim)
- [Impressão 3D no Rio Grande do Norte](${SITE_URL}/impressao-3d/rio-grande-do-norte)
- [Guias sobre impressão 3D](${SITE_URL}/guias): materiais, presentes personalizados e cuidados com as peças
- [Perguntas frequentes](${SITE_URL}/faq): prazos, pagamento, frete e trocas
- [Trocas e devoluções](${SITE_URL}/trocas-e-devolucoes)
- [Sobre a Fazaê](${SITE_URL}/sobre)
- [Contato](${SITE_URL}/contato)

## Dados úteis
- Pagamento: Pix (com desconto), cartão e boleto
- Feed de produtos: ${SITE_URL}/merchant-feed.xml
- Sitemap: ${SITE_URL}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=86400" } });
}
