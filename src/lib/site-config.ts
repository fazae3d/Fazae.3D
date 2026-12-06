/** Placeholder production domain, update when the real domain is confirmed. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.fazae3d.com.br";
export const SITE_NAME = "Fazaê";

/**
 * Jeitos como as pessoas escrevem o nome da loja na busca (sem acento, separado, com "i" no lugar do "ê").
 * Entram nos dados estruturados (alternateName) e no texto da página Sobre e do FAQ, para o Google ligar todos à Fazaê 3D.
 */
export const BRAND_ALTERNATE_NAMES = [
  "Fazaê",
  "Fazae 3D",
  "Fazae",
  "Fazaê3D",
  "Fazae3D",
  "Faz aê 3D",
  "Faz ae 3D",
  "Faz aí 3D",
  "Fazaí 3D",
  "Fazai 3D",
  "Fazaí",
  "Fazai",
  "Fazer 3D",
];

/** Cidades do RN que mais procuram impressão 3D, citadas na página do estado (as de entrega local vêm das Regras da loja). */
export const RN_CITIES = [
  "Natal",
  "Parnamirim",
  "São Gonçalo do Amarante",
  "Macaíba",
  "Extremoz",
  "Ceará-Mirim",
  "São José de Mipibu",
  "Nísia Floresta",
  "Mossoró",
  "Caicó",
  "Assu",
  "Currais Novos",
  "Pau dos Ferros",
];

/** Temporary static value while the store's Settings model isn't wired to a Fazaê database yet, see /admin/configuracoes once that phase lands. */
export const DEFAULT_WHATSAPP_NUMBER = "5584999999999";

const DEFAULT_WHATSAPP_MESSAGE = "Olá! Tenho uma ideia para imprimir em 3D.";

export function getWhatsAppLink(whatsappNumber: string = DEFAULT_WHATSAPP_NUMBER, message: string = DEFAULT_WHATSAPP_MESSAGE) {
  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
}
