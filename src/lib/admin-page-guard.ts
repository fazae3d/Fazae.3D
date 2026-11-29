import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";

/**
 * Confere, no início de cada página do painel, que quem está vendo ainda é administrador. O cabeçalho do painel (layout) também
 * confere, mas ele NÃO é executado de novo quando a pessoa navega de uma tela para outra, então sem esta conferência quem perdeu o
 * acesso continuaria lendo clientes, conversas e finanças até o login expirar. `auth()` reconfere o papel no banco (com cache curto).
 */
export async function requireAdminPage(): Promise<void> {
  if (ADMIN_AUTH_DISABLED) return;
  const session = await auth();
  if (session?.user?.role !== "admin") redirect("/");
}
