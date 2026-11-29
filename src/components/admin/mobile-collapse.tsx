"use client";

import { useState, type ReactNode } from "react";

/**
 * No celular, esconde um bloco longo (formulário, filtros) atrás de um botão para o conteúdo principal da tela aparecer logo;
 * no computador o bloco fica sempre aberto. O conteúdo é o mesmo nos dois (nada duplicado), só muda a visibilidade.
 */
export function MobileCollapse({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-mist px-4 text-sm font-medium md:hidden"
      >
        {title}
        <span aria-hidden="true" className="text-lg leading-none text-graphite">
          {open ? "−" : "+"}
        </span>
      </button>
      <div className={open ? "mt-3 md:mt-0" : "hidden md:block"}>{children}</div>
    </div>
  );
}
