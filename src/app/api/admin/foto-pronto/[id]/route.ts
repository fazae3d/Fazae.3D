import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ADMIN_AUTH_DISABLED } from "@/lib/dev-flags";
import { findOrderById } from "@/server/repositories/order-repository";
import { signedMediaUrl } from "@/server/whatsapp/media";

export const dynamic = "force-dynamic";

/**
 * Baixa a foto do produto pronto de um pedido (botão Baixar do visualizador da Produção). Confere o login do administrador e manda
 * para um endereço temporário de 2 minutos que já baixa o arquivo com o nome "produto-pronto-<pedido>.<ext>".
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!ADMIN_AUTH_DISABLED) {
    const session = await auth();
    if (session?.user?.role !== "admin") return new NextResponse("Acesso restrito ao administrador.", { status: 403 });
  }
  const { id } = await params;
  const order = await findOrderById(id);
  if (!order?.readyPhotoPath) return new NextResponse("Foto indisponível.", { status: 404 });
  const extension = /\.([a-z0-9]{1,8})$/i.exec(order.readyPhotoPath)?.[1] ?? "jpg";
  const target = await signedMediaUrl(order.readyPhotoPath, 120, `produto-pronto-${order.id}.${extension}`);
  if (!target) return new NextResponse("Foto indisponível.", { status: 404 });
  return NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "private, max-age=60" } });
}
