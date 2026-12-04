"use client";

import { useEffect, useRef, useState } from "react";

export type ViewerPhoto = { src: string; downloadHref: string };

/** Distância mínima (px) do deslize no celular para passar de foto. */
const SWIPE_PX = 50;

/**
 * Carrossel de fotos na própria tela (sem abrir outra aba), só para ver: fundo escuro, setas (na tela e no teclado), deslizar o dedo no
 * celular, contador "2 de 4" e Baixar da foto aberta. Esc, Fechar ou clique fora fecham. `downloadHref` é uma rota do painel que confere
 * o login e baixa o arquivo.
 */
export function PhotoViewer({ photos, startIndex = 0, alt, onClose }: { photos: ViewerPhoto[]; startIndex?: number; alt: string; onClose: () => void }) {
  const total = photos.length;
  const [index, setIndex] = useState(Math.min(Math.max(0, startIndex), Math.max(0, total - 1)));
  const touchX = useRef<number | null>(null);
  const prev = () => setIndex((i) => Math.max(0, i - 1));
  const next = () => setIndex((i) => Math.min(total - 1, i + 1));

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(total - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [total]);

  const photo = photos[index];
  if (!photo) return null;
  const nav = "absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-xl text-white hover:bg-black/80 disabled:opacity-30";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black/90" role="dialog" aria-modal="true" aria-label="Fotos ampliadas" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <span>{total > 1 ? `${index + 1} de ${total}` : ""}</span>
        <div className="flex items-center gap-2">
          <a href={photo.downloadHref} download className="rounded-lg border border-white/30 px-3.5 py-2 text-sm hover:bg-white/10">
            Baixar
          </a>
          <button type="button" onClick={onClose} className="rounded-lg border border-white/30 px-3.5 py-2 text-sm hover:bg-white/10" aria-label="Fechar">
            Fechar
          </button>
        </div>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6"
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (start === null || end === undefined) return;
          if (end - start > SWIPE_PX) prev();
          else if (start - end > SWIPE_PX) next();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={photo.src} src={photo.src} alt={total > 1 ? `${alt} (${index + 1} de ${total})` : alt} referrerPolicy="no-referrer" className="max-h-full max-w-full select-none object-contain" onClick={(e) => e.stopPropagation()} />
        {total > 1 ? (
          <>
            <button type="button" className={`${nav} left-2`} disabled={index === 0} onClick={(e) => { e.stopPropagation(); prev(); }} aria-label="Foto anterior">
              ‹
            </button>
            <button type="button" className={`${nav} right-2`} disabled={index === total - 1} onClick={(e) => { e.stopPropagation(); next(); }} aria-label="Próxima foto">
              ›
            </button>
          </>
        ) : null}
      </div>
      {total > 1 ? (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 pb-4" onClick={(e) => e.stopPropagation()}>
          {photos.map((p, i) => (
            <button key={p.src} type="button" onClick={() => setIndex(i)} aria-label={`Ver foto ${i + 1}`} className={`shrink-0 rounded border-2 ${i === index ? "border-white" : "border-transparent opacity-60 hover:opacity-100"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} alt="" className="h-12 w-12 rounded object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
