"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PdpFieldError } from "./pdp-field";

// Una pregunta de la entrega ("Tu zona", "¿Qué día…?"). Al elegir, las demás
// opciones se cierran y queda la elegida con "Cambiar": el cliente solo ve lo
// que falta. Son botones y no radios: con flechas del teclado un radio
// elegiría (y cerraría) la primera opción sin querer.
export type CheckoutOption = { value: string; title: string; detail?: string | null };

export function CheckoutChoice({
  id,
  title,
  options,
  value,
  onChoose,
  Icon,
  columns = false,
  error,
}: {
  id: string;
  title: string;
  options: CheckoutOption[];
  value: string;
  onChoose: (value: string) => void;
  Icon: LucideIcon;
  // Opciones cortas (días, horas): dos por renglón.
  columns?: boolean;
  error?: string;
}) {
  const [changing, setChanging] = useState(false);
  const chosen = options.find((o) => o.value === value);
  const open = !chosen || changing;
  const group = useRef<HTMLDivElement>(null);
  // "Cambiar" desaparece al tocarlo: el foco pasa a las opciones.
  useEffect(() => {
    if (changing) group.current?.focus();
  }, [changing]);

  return (
    <section aria-labelledby={`${id}-titulo`} data-pregunta={open ? "abierta" : "lista"} className="flex flex-col gap-2.5">
      <h2 id={`${id}-titulo`} className={cn(open ? "text-[21px] font-bold leading-6" : "text-base leading-5 text-pdp-text-2")}>
        {title}
      </h2>
      {open ? (
        <div
          id={id}
          ref={group}
          role="group"
          aria-labelledby={`${id}-titulo`}
          aria-describedby={error ? `${id}-error` : undefined}
          tabIndex={-1}
          className={cn("grid gap-2.5 outline-none", columns && "grid-cols-2")}
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={o.value === value}
              onClick={() => {
                setChanging(false);
                onChoose(o.value);
              }}
              className={cn(
                "flex min-h-[68px] items-center gap-3 rounded-[20px] border-2 px-4 py-3 text-left text-pdp-ink",
                o.value === value ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
              )}
            >
              {!columns && <Icon className="h-6 w-6 flex-shrink-0 text-pdp-caramel-deep" strokeWidth={2} aria-hidden="true" />}
              <OptionText option={o} />
              {!columns && <ArrowRight className="ml-auto h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex min-h-[68px] items-center gap-3 rounded-[20px] border-2 border-pdp-ink bg-pdp-honey px-4 py-2" data-testid={`${id}-elegido`}>
          <Icon className="h-6 w-6 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
          <OptionText option={chosen} />
          {options.length > 1 && (
            <button
              type="button"
              onClick={() => setChanging(true)}
              aria-label={`Cambiar: ${title}`}
              className="-mr-1 ml-auto inline-flex min-h-11 flex-shrink-0 items-center px-1 text-base font-semibold underline underline-offset-4"
            >
              Cambiar
            </button>
          )}
        </div>
      )}
      <PdpFieldError id={`${id}-error`} live={false}>
        {open ? error : undefined}
      </PdpFieldError>
    </section>
  );
}

function OptionText({ option }: { option: CheckoutOption }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="break-words text-[18px] font-semibold leading-[22px]">{option.title}</span>
      {option.detail && <span className="break-words text-base leading-5 text-pdp-ink/80">{option.detail}</span>}
    </span>
  );
}

// "Paso 2 de 3 · Tus datos", con la barra de avance.
export function CheckoutProgress({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="flex flex-col gap-2" data-testid="pasos-pedido">
      <p className="text-base text-pdp-text-2">
        Paso {current + 1} de {steps.length} · <span className="font-semibold text-pdp-ink">{steps[current]}</span>
      </p>
      <div className="flex gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s} className={cn("h-2 flex-1 rounded-full", i <= current ? "bg-pdp-caramel" : "bg-pdp-border")} />
        ))}
      </div>
    </div>
  );
}
