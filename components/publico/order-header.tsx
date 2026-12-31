"use client";

import { useEffect } from "react";
import { Check, PawPrint } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrderCelebration } from "./order-celebration";

const PAWS = [
  "left-[6%] top-[9%] h-8 w-8 -rotate-12 text-pdp-caramel",
  "left-[31%] top-[4%] h-6 w-6 rotate-6 text-pdp-ink",
  "left-[67%] top-[3%] h-6 w-6 -rotate-6 text-pdp-caramel",
  "left-[85%] top-[8%] h-9 w-9 rotate-12 text-pdp-surface",
  "left-[2%] top-[42%] h-6 w-6 rotate-12 text-pdp-ink",
  "left-[91%] top-[44%] h-6 w-6 -rotate-12 text-pdp-surface",
  "max-md:hidden left-[8%] top-[82%] h-7 w-7 -rotate-6 text-pdp-surface",
  "max-md:hidden left-[84%] top-[80%] h-9 w-9 rotate-6 text-pdp-caramel",
];

// Título de la página del pedido. Recién hecho, lo celebra; después dice cómo va.
export function OrderHeader({
  token,
  title,
  doneTitle,
  subtitle,
  meta,
}: {
  token: string;
  title: string;
  // "¡Listo, Mariana!": solo recién hecho. null = no se celebra.
  doneTitle: string | null;
  subtitle: string | null;
  meta: string;
}) {
  const fresh = useOrderCelebration((s) => s.token === token) && doneTitle !== null;
  // Al salir de la página ya no es "recién hecho".
  useEffect(() => () => useOrderCelebration.setState({ token: null }), []);

  if (!fresh) {
    return (
      <header className="flex flex-col gap-1 px-1 pt-2">
        <h1 className="text-balance text-[34px] font-bold leading-[38px] tracking-[-0.6px]">{title}</h1>
        {subtitle && <p className="text-lg leading-6">{subtitle}</p>}
        <p className="text-base text-pdp-text-2">{meta}</p>
      </header>
    );
  }
  return (
    <header
      data-testid="pedido-celebracion"
      className="relative -mx-5 overflow-hidden bg-pdp-honey px-5 pb-8 pt-10 text-center md:mx-0 md:rounded-pdp-panel"
    >
      {PAWS.map((paw, i) => (
        <PawPrint
          key={paw}
          className={cn("pdp-cae absolute fill-current", paw)}
          style={{ animationDelay: `${i * 70}ms` }}
          strokeWidth={1}
          aria-hidden="true"
        />
      ))}
      <div className="relative flex flex-col items-center gap-3">
        <span className="pdp-palomita flex h-[92px] w-[92px] items-center justify-center rounded-full bg-pdp-ink text-pdp-honey">
          <Check className="h-12 w-12" strokeWidth={3} aria-hidden="true" />
        </span>
        <h1 className="max-w-full text-balance break-words px-4 text-[44px] font-bold leading-[46px] tracking-[-1px]">{doneTitle}</h1>
        {subtitle && <p className="max-w-[330px] text-xl font-medium leading-[26px]">{subtitle}</p>}
        <p className="text-base">{meta}</p>
      </div>
    </header>
  );
}
