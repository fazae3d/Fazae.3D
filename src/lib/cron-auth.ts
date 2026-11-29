import { timingSafeEqual } from "crypto";

/**
 * Confere o "Authorization: Bearer CRON_SECRET" dos agendadores em tempo constante (comparar com === deixa o tempo de resposta
 * revelar quantos caracteres do início estão certos). Em produção, sem CRON_SECRET a rota fica fechada.
 */
export function isCronAuthorized(request: { headers: { get(name: string): string | null } }): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
