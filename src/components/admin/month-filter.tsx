"use client";

import { useRouter } from "next/navigation";
import { Select, type SelectOption } from "@/components/select";

/**
 * Filtro de mês das telas de Finanças: escolher um mês já atualiza a tela (sem botão Aplicar). Cada aba usa o seu endereço
 * (`basePath`) e pode manter outros parâmetros da URL (`extra`, ex.: a subaba aberta).
 */
export function MonthFilter({ value, options, basePath = "/admin/financas", extra = {} }: { value: string; options: SelectOption[]; basePath?: string; extra?: Record<string, string> }) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-3">
      <span className="label-caps text-[11px] text-graphite">Mês</span>
      <Select
        value={value}
        onChange={(mes) => {
          const params = new URLSearchParams(extra);
          if (mes) params.set("mes", mes);
          const query = params.toString();
          router.replace(query ? `${basePath}?${query}` : basePath);
        }}
        className="min-w-[220px] border border-mist bg-paper px-3 py-2.5 text-sm focus:border-petrol"
        options={options}
      />
    </div>
  );
}
