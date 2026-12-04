"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Order } from "@/server/types";
import { firstName, formatPrice } from "@/lib/format";
import { MAX_READY_PHOTOS, type ReadyPhoto } from "@/lib/ready-photos";
import { prepareReadyPhotoAction, saveReadyPhotosAction, sendReadyPhotoAction } from "@/app/admin/producao/actions";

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

/** Foto na lista do pop-up: já guardada (tem caminho) ou escolhida agora (tem arquivo, ainda não subiu). */
type Item = { key: string; url: string; path?: string; file?: File };

let counter = 0;
const newKey = () => `nova-${(counter += 1)}`;

export function ReadyPhotoDialog({
  order,
  photos,
  template,
  alreadySent,
  onClose,
  onSaved,
  onSent,
}: {
  order: Order;
  photos: ReadyPhoto[];
  template: string;
  alreadySent: boolean;
  onClose: () => void;
  onSaved: (photos: ReadyPhoto[]) => void;
  onSent: (warning?: string) => void;
}) {
  const [step, setStep] = useState<"foto" | "enviar">(photos.length > 0 ? "enviar" : "foto");
  const [saved, setSaved] = useState<ReadyPhoto[]>(photos);
  const [items, setItems] = useState<Item[]>(() => photos.map((p) => ({ key: p.path, url: p.url, path: p.path })));
  const [pending, setPending] = useState<"salvando" | "enviando" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const localUrls = useRef<string[]>([]);
  // Fotos escolhidas que já subiram (chave -> caminho): se outra falhar no meio, estas não sobem de novo na próxima tentativa.
  const uploaded = useRef(new Map<string, string>());

  // Prévias locais (fotos escolhidas e ainda não salvas) são liberadas ao fechar.
  useEffect(() => () => localUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const dirty = items.length !== saved.length || items.some((it, i) => it.path !== saved[i]?.path);
  const room = MAX_READY_PHOTOS - items.length;

  const pick = (list: FileList | null) => {
    setError(null);
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    if (input.current) input.current.value = "";
    if (files.length === 0) return;
    if (files.length > room) setError(`No máximo ${MAX_READY_PHOTOS} fotos por pedido: ${room > 0 ? `entraram só ${room}` : "tire alguma para colocar outra"}.`);
    const added = files.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      localUrls.current.push(url);
      return { key: newKey(), url, file };
    });
    setItems((prev) => [...prev, ...added]);
  };

  const remove = (key: string) => {
    setError(null);
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const save = async () => {
    setError(null);
    setPending("salvando");
    try {
      const paths: string[] = [];
      for (const it of items) {
        const done = it.path ?? uploaded.current.get(it.key);
        if (done) {
          paths.push(done);
          continue;
        }
        if (!it.file) continue;
        const blob = await shrinkPhoto(it.file);
        const type = blob === it.file ? it.file.type : "image/jpeg";
        const name = blob === it.file ? it.file.name : "produto-pronto.jpg";
        const prepared = await prepareReadyPhotoAction(order.id, { fileName: name, contentType: type, size: blob.size });
        if (!prepared.success) throw new Error(prepared.error);
        const form = new FormData();
        form.append("cacheControl", "3600");
        form.append("", new Blob([blob], { type }));
        const upload = await fetch(prepared.uploadUrl, { method: "PUT", body: form, headers: { "x-upsert": "false" } });
        if (!upload.ok) throw new Error("Não foi possível subir uma das fotos. Confira a internet e tente de novo.");
        uploaded.current.set(it.key, prepared.path);
        paths.push(prepared.path);
      }
      const result = await saveReadyPhotosAction(order.id, paths);
      if (!result.success) throw new Error(result.error);
      setSaved(result.photos);
      setItems(result.photos.map((p) => ({ key: p.path, url: p.url, path: p.path })));
      onSaved(result.photos);
      if (result.photos.length > 0) setStep("enviar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar as fotos.");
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
    onSent(result.warning);
  };

  const customer = order.customerName ?? order.userEmail ?? "Cliente sem nome";
  const noPhone = !order.customerPhone;
  const thumb = "relative h-20 w-20 shrink-0 overflow-hidden rounded border border-mist";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Fotos do produto pronto">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto border border-mist bg-paper p-5 text-ink">
        <div>
          <p className="label-caps text-xs text-graphite">Produto pronto</p>
          <p className="mt-1 text-sm">
            {customer} <span className="text-graphite">· pedido {order.id}</span>
          </p>
        </div>

        {step === "foto" ? (
          <>
            <p className="text-xs text-graphite">
              Anexe até {MAX_READY_PHOTOS} fotos da peça pronta. Depois de salvar, aparece o botão para mandar as fotos ao cliente com a mensagem de produto pronto. Nada é enviado sozinho.
            </p>
            <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={(e) => pick(e.target.files)} />
            {items.length === 0 ? (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded border border-dashed border-mist text-sm text-graphite transition-colors hover:border-petrol hover:text-petrol"
              >
                <span>Toque para tirar ou escolher as fotos</span>
                <span className="text-[11px]">Dá para escolher várias de uma vez (JPG, PNG ou WEBP)</span>
              </button>
            ) : (
              <div className="flex flex-wrap gap-2">
                {items.map((it, i) => (
                  <div key={it.key} className={thumb}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.url} alt={`Foto ${i + 1} do produto pronto`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => remove(it.key)}
                      disabled={pending !== null}
                      aria-label={`Tirar a foto ${i + 1}`}
                      className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-xs text-white hover:bg-black disabled:opacity-40"
                    >
                      ✕
                    </button>
                    {i === 0 ? <span className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-center text-[9px] text-white">vai com a mensagem</span> : null}
                  </div>
                ))}
                {room > 0 ? (
                  <button
                    type="button"
                    onClick={() => input.current?.click()}
                    disabled={pending !== null}
                    className={`${thumb} grid place-items-center border-dashed text-2xl text-graphite hover:border-petrol hover:text-petrol disabled:opacity-40`}
                    aria-label="Adicionar fotos"
                  >
                    +
                  </button>
                ) : null}
              </div>
            )}
            <p className="text-[11px] text-graphite">{items.length} de {MAX_READY_PHOTOS} fotos</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={save}
                disabled={!dirty || pending !== null || (items.length === 0 && saved.length === 0)}
                className="label-caps border border-petrol bg-petrol px-4 py-2.5 text-[11px] text-[#111] transition-opacity disabled:opacity-40"
              >
                {pending === "salvando" ? "Salvando..." : items.length === 0 ? "Tirar todas as fotos" : "Salvar fotos"}
              </button>
              {saved.length > 0 && !dirty ? (
                <button type="button" onClick={() => setStep("enviar")} disabled={pending !== null} className="label-caps border border-mist px-4 py-2.5 text-[11px] text-graphite hover:border-ink disabled:opacity-40">
                  Ir para o envio
                </button>
              ) : null}
              <button type="button" onClick={onClose} disabled={pending !== null} className="label-caps px-3 py-2.5 text-[11px] text-graphite hover:text-ink disabled:opacity-40">
                Agora não
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {saved.map((p, i) => (
                <div key={p.path} className={thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Foto ${i + 1} do produto pronto`} className="h-full w-full object-cover" />
                </div>
              ))}
            </div>
            <div>
              <p className="label-caps text-[10px] text-graphite">Mensagem que vai junto com a primeira foto</p>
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
                {pending === "enviando" ? "Enviando..." : saved.length > 1 ? `Enviar ao cliente (${saved.length} fotos)` : "Enviar ao cliente"}
              </button>
              {!alreadySent ? (
                <button type="button" onClick={() => setStep("foto")} disabled={pending !== null} className="label-caps border border-mist px-4 py-2.5 text-[11px] text-graphite hover:border-ink disabled:opacity-40">
                  Mudar fotos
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
