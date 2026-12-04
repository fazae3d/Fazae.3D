import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";
import { findOrderById } from "@/server/repositories/order-repository";
import { signedMediaUrl } from "@/server/whatsapp/media";

export const dynamic = "force-dynamic";

/**
 * Baixa uma foto do produto pronto de um pedido (botão Baixar do carrossel da Produção). `?n=` escolhe a foto, contando de 1 (sem ele,
 * a primeira). Confere o login do administrador e manda para um endereço temporário de 2 minutos que já baixa o arquivo com o nome
 * "produto-pronto-<pedido>-<n>.<ext>".
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!ADMIN_AUTH_DISABLED) {
    const session = await auth();
    if (session?.user?.role !== "admin") return new NextResponse("Acesso restrito ao administrador.", { status: 403 });
  }
  const { id } = await params;
  const order = await findOrderById(id);
  const paths = order?.readyPhotoPaths ?? [];
  const n = Math.max(1, Math.floor(Number(new URL(request.url).searchParams.get("n") ?? "1")) || 1);
  const path = paths[n - 1];
  if (!order || !path) return new NextResponse("Foto indisponível.", { status: 404 });
  const extension = /\.([a-z0-9]{1,8})$/i.exec(path)?.[1] ?? "jpg";
  const target = await signedMediaUrl(path, 120, `produto-pronto-${order.id}-${n}.${extension}`);
  if (!target) return new NextResponse("Foto indisponível.", { status: 404 });
  return NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "private, max-age=60" } });
}
