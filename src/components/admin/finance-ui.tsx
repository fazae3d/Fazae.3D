import Link from "next/link";
import type { ReactNode } from "react";
import { formatPrice } from "@/lib/format";
import type { CashForecast } from "@/lib/cash-flow";

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-11" vira "novembro de 2026". */
export function monthLabel(key: string) {
  const [year, month] = key.split("-");
  return `${MONTH_NAMES[Number(month) - 1]} de ${year}`;
}

/** "2026-11-28" vira "28/11/2026". */
export function formatDay(day: string) {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/** "2026-11-28" vira "28/11". */
export function shortDay(day: string) {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

type Tone = "positive" | "negative" | "neutral" | "warning";

const TONE_TEXT: Record<Tone, string> = { positive: "text-petrol", negative: "text-red-500", neutral: "text-ink", warning: "text-sand" };

/** Cartão de número: rótulo pequeno, valor grande e uma linha de apoio. Com `href` o cartão inteiro leva à tela do assunto. */
export function KpiCard({ label, value, sublabel, tone = "neutral", href }: { label: string; value: string; sublabel?: ReactNode; tone?: Tone; href?: string }) {
  const body = (
    <>
      <p className="label-caps text-[11px] text-graphite">{label}</p>
      <p className={`font-display mt-2 whitespace-nowrap text-xl sm:text-2xl ${TONE_TEXT[tone]}`}>{value}</p>
      {sublabel ? <p className="mt-1 text-xs text-graphite">{sublabel}</p> : null}
    </>
  );
  const classes = "block border border-mist p-4 sm:p-5";
  return href ? (
    <Link href={href} className={`${classes} transition-colors hover:border-petrol`}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

/** Bloco com título (e uma ação opcional à direita), para separar assuntos dentro de uma aba. */
export function Section({ title, hint, action, children }: { title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="label-caps text-[11px] text-graphite">{title}</h2>
          {hint ? <p className="mt-1 text-xs text-graphite">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Botão de filtro que é um link (o filtro vive na URL: dá para compartilhar e voltar). */
export function FilterChip({ href, active, label, count, tone }: { href: string; active: boolean; label: string; count?: number; tone?: "danger" }) {
  const base = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors";
  const state = active ? "border-ink bg-ink text-paper" : tone === "danger" && (count ?? 0) > 0 ? "border-red-500/50 text-red-500 hover:border-red-500" : "border-mist text-graphite hover:border-ink hover:text-ink";
  return (
    <Link href={href} className={`${base} ${state}`} aria-current={active ? "true" : undefined}>
      {label}
      {count !== undefined ? <span className={active ? "opacity-80" : "text-graphite"}>{count}</span> : null}
    </Link>
  );
}

const BADGE: Record<"danger" | "warning" | "success" | "neutral", string> = {
  danger: "bg-red-500/10 text-red-500",
  warning: "bg-sand/15 text-sand",
  success: "bg-petrol/10 text-petrol",
  neutral: "bg-mist text-graphite",
};

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof BADGE; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${BADGE[tone]}`}>{children}</span>;
}

/** Texto de ajuda curto abaixo de um bloco. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-xs text-graphite">{children}</p>;
}

export function EmptyBlock({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-mist px-5 py-8 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children ? <p className="mx-auto mt-1 max-w-md text-xs text-graphite">{children}</p> : null}
    </div>
  );
}

export function ProgressBar({ pct, tone = "positive" }: { pct: number; tone?: "positive" | "warning" | "negative" }) {
  const color = tone === "negative" ? "bg-red-500" : tone === "warning" ? "bg-sand" : "bg-petrol";
  return (
    <div className="h-1.5 w-full bg-mist" role="progressbar" aria-valuenow={Math.min(100, Math.max(0, Math.round(pct)))} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-1.5 ${color}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

/**
 * Previsão do saldo semana a semana, em barras: para cima o que sobra, para baixo (vermelho) o que faltaria. Conta só as contas
 * já lançadas, sem vendas novas.
 */
export function ForecastBars({ start, forecast }: { start: number; forecast: CashForecast }) {
  const values = [start, ...forecast.points.map((p) => p.balance)];
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
  const half = 56;
  return (
    <div>
      <div className="flex items-stretch gap-1.5 sm:gap-2" role="img" aria-label="Saldo previsto nas próximas semanas">
        {forecast.points.map((p) => {
          const height = Math.max(2, Math.round((Math.abs(p.balance) / maxAbs) * half));
          const negative = p.balance < 0;
          return (
            <div key={p.index} className="flex min-w-0 flex-1 flex-col items-center" title={`Até ${shortDay(p.to)}: ${formatPrice(p.balance)}${p.due > 0 ? ` (vencem ${formatPrice(p.due)})` : ""}`}>
              <div className="flex w-full items-end justify-center" style={{ height: half }}>
                {!negative ? <div className="w-full max-w-[44px] bg-petrol/70" style={{ height }} /> : null}
              </div>
              <div className="h-px w-full bg-mist" />
              <div className="flex w-full items-start justify-center" style={{ height: half }}>
                {negative ? <div className="w-full max-w-[44px] bg-red-500/70" style={{ height }} /> : null}
              </div>
              <span className="mt-1 text-[10px] text-graphite">{shortDay(p.to)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
