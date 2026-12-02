"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Order } from "@/server/types";
import { firstName, formatPrice } from "@/lib/format";
import { prepareReadyPhotoAction, saveReadyPhotoAction, sendReadyPhotoAction } from "@/app/admin/producao/actions";

/** Lado maior da foto depois de reduzida: nítida no WhatsApp e leve no armazenamento (foto de celular costuma ter 4 a 10 MB). */
const MAX_SIDE = 1600;

/** Reduz a foto no próprio navegador antes de subir. Se o navegador não conseguir ler o formato, sobe o arquivo como veio. */
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/** A mensagem como o cliente vai ler (mesmas variáveis do aviso enviado pelo servidor). */
function previewMessage(template: string, order: Order): string {
  const vars: Record<string, string> = {
    nome: firstName(order.customerName ?? order.address?.recipient ?? "tudo bem"),
    pedido: order.id,
    total: formatPrice(order.total),
    rastreio: order.tracking ?? "",
  };
  return template
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => vars[key.toLowerCase()] ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function ReadyPhotoDialog({
  order,
  photoUrl,
  template,
  alreadySent,
  onClose,
  onSaved,
  onSent,
}: {
  order: Order;
  photoUrl?: string;
  template: string;
  alreadySent: boolean;
  onClose: () => void;
  onSaved: (url: string) => void;
  onSent: () => void;
}) {
  const [step, setStep] = useState<"foto" | "enviar">(photoUrl ? "enviar" : "foto");
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | undefined>(photoUrl);
  const [pending, setPending] = useState<"salvando" | "enviando" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (localUrl) URL.revokeObjectURL(localUrl);
  }, [localUrl]);

  const pick = (chosen: File | undefined) => {
    setError(null);
    if (!chosen) return;
    if (!chosen.type.startsWith("image/")) {
      setError("Escolha uma foto.");
      return;
    }
    if (localUrl) URL.revokeObjectURL(localUrl);
    setFile(chosen);
    setLocalUrl(URL.createObjectURL(chosen));
  };

  const save = async () => {
    if (!file) return;
    setError(null);
    setPending("salvando");
    try {
      const blob = await shrinkPhoto(file);
      const type = blob === file ? file.type : "image/jpeg";
      const name = blob === file ? file.name : "produto-pronto.jpg";
      const prepared = await prepareReadyPhotoAction(order.id, { fileName: name, contentType: type, size: blob.size });
      if (!prepared.success) throw new Error(prepared.error);
      const form = new FormData();
      form.append("cacheControl", "3600");
      form.append("", new Blob([blob], { type }));
      const upload = await fetch(prepared.uploadUrl, { method: "PUT", body: form, headers: { "x-upsert": "false" } });
      if (!upload.ok) throw new Error("Não foi possível subir a foto. Confira a internet e tente de novo.");
      const saved = await saveReadyPhotoAction(order.id, prepared.path);
      if (!saved.success) throw new Error(saved.error);
      setSavedUrl(saved.url);
      onSaved(saved.url);
      setStep("enviar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar a foto.");
    } finally {
      setPending(null);
    }
  };

  const send = async () => {
    setError(null);
    setPending("enviando");
    const result = await sendReadyPhotoAction(order.id);
    setPending(null);
    if (!result.success) {
      setError(result.error);
      return;
    }
    onSent();
  };

  const customer = order.customerName ?? order.userEmail ?? "Cliente sem nome";
  const noPhone = !order.customerPhone;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Foto do produto pronto">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto border border-mist bg-paper p-5 text-ink">
        <div>
          <p className="label-caps text-xs text-graphite">Produto pronto</p>
          <p className="mt-1 text-sm">
            {customer} <span className="text-graphite">· pedido {order.id}</span>
          </p>
        </div>

        {step === "foto" ? (
          <>
            <p className="text-xs text-graphite">Anexe uma foto da peça pronta. Depois de salvar, aparece o botão para mandar a foto ao cliente com a mensagem de produto pronto. Nada é enviado sozinho.</p>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            {localUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={localUrl} alt="Prévia da foto do produto pronto" className="max-h-72 w-full rounded border border-mist object-contain" />
            ) : (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded border border-dashed border-mist text-sm text-graphite transition-colors hover:border-petrol hover:text-petrol"
              >
                <span>Toque para tirar ou escolher a foto</span>
                <span className="text-[11px]">JPG, PNG ou WEBP</span>
              </button>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={save}
                disabled={!file || pending !== null}
                className="label-caps border border-petrol bg-petrol px-4 py-2.5 text-[11px] text-[#111] transition-opacity disabled:opacity-40"
              >
                {pending === "salvando" ? "Salvando..." : "Salvar foto"}
              </button>
              {localUrl ? (
                <button type="button" onClick={() => input.current?.click()} disabled={pending !== null} className="label-caps border border-mist px-4 py-2.5 text-[11px] text-graphite hover:border-ink disabled:opacity-40">
                  Trocar foto
                </button>
              ) : null}
              <button type="button" onClick={onClose} disabled={pending !== null} className="label-caps px-3 py-2.5 text-[11px] text-graphite hover:text-ink disabled:opacity-40">
                {savedUrl ? "Voltar" : "Agora não"}
              </button>
            </div>
          </>
        ) : (
          <>
            {savedUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={savedUrl} alt="Foto do produto pronto" className="max-h-72 w-full rounded border border-mist object-contain" />
            ) : null}
            <div>
              <p className="label-caps text-[10px] text-graphite">Mensagem que vai junto com a foto</p>
              <p className="mt-1 whitespace-pre-line rounded border border-mist bg-mist/20 p-3 text-sm">{previewMessage(template, order)}</p>
              <Link href="/admin/conversas/ajustes" className="mt-1 inline-block text-[11px] text-petrol hover:underline">
                Personalizar esta mensagem (Conversas, Ajustes, Pedido pronto)
              </Link>
            </div>
            {alreadySent ? <p className="text-xs text-petrol">O aviso de produto pronto já foi enviado para este cliente.</p> : null}
            {noPhone ? <p className="text-xs text-amber-500">Este pedido não tem telefone. Cadastre o telefone em Pedidos para poder enviar.</p> : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={send}
                disabled={alreadySent || noPhone || pending !== null}
                className="label-caps border border-petrol bg-petrol px-4 py-2.5 text-[11px] text-[#111] transition-opacity disabled:opacity-40"
              >
                {pending === "enviando" ? "Enviando..." : "Enviar ao cliente"}
              </button>
              {!alreadySent ? (
                <button type="button" onClick={() => setStep("foto")} disabled={pending !== null} className="label-caps border border-mist px-4 py-2.5 text-[11px] text-graphite hover:border-ink disabled:opacity-40">
                  Trocar foto
                </button>
              ) : null}
              <button type="button" onClick={onClose} disabled={pending !== null} className="label-caps px-3 py-2.5 text-[11px] text-graphite hover:text-ink disabled:opacity-40">
                {alreadySent ? "Fechar" : "Enviar depois"}
              </button>
            </div>
          </>
        )}

        {error ? <p className="text-[11px] text-red-500">{error}</p> : null}
      </div>
    </div>
  );
}
