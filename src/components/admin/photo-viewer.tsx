"use client";

import { useEffect } from "react";

/**
 * Foto ampliada na própria tela (sem abrir outra aba), só para ver: fundo escuro, botões Baixar e Fechar, Esc ou clique fora fecha.
 * `downloadHref` é uma rota do painel que confere o login e baixa o arquivo.
 */
export function PhotoViewer({ src, alt, downloadHref, onClose }: { src: string; alt: string; downloadHref: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black/90" role="dialog" aria-modal="true" aria-label="Foto ampliada" onClick={onClose}>
      <div className="flex items-center justify-end gap-2 px-4 py-3 text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <a href={downloadHref} download className="rounded-lg border border-white/30 px-3.5 py-2 text-sm hover:bg-white/10">
          Baixar
        </a>
        <button type="button" onClick={onClose} className="rounded-lg border border-white/30 px-3.5 py-2 text-sm hover:bg-white/10" aria-label="Fechar">
          Fechar
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
      </div>
    </div>
  );
}
