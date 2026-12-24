"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { countdownWords, formatCountdown } from "@/lib/flash-sales-shared";
import { cn } from "@/lib/utils";

// Cuenta regresiva de una oferta relámpago (lib/flash-sales-shared.ts).
// Se pinta después de montar (el reloj del servidor y el del navegador no
// coinciden al segundo). El número cambia cada segundo solo a la vista; el
// lector de pantalla lee "Termina en 2 horas y 14 minutos", que se
// actualiza por minuto sin anunciarse. Al llegar a cero la página se
// vuelve a pedir y el producto regresa a su precio.
export function FlashCountdown({
  endsAt,
  className,
  label = "Termina en",
}: {
  endsAt: number;
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const refreshed = useRef(false);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const left = now === null ? null : endsAt - now;
  useEffect(() => {
    if (left !== null && left <= 0 && !refreshed.current) {
      refreshed.current = true;
      router.refresh();
    }
  }, [left, router]);

  return (
    <span className={cn("inline-flex items-center gap-1 tabular-nums", className)} data-testid="cuenta-regresiva">
      <Zap className="h-3.5 w-3.5 flex-shrink-0 fill-current" strokeWidth={1.75} aria-hidden="true" />
      {left === null ? (
        <span className="invisible">{label} 00:00:00</span>
      ) : left <= 0 ? (
        <span>Terminó</span>
      ) : (
        <>
          <span aria-hidden="true">
            {label} {formatCountdown(left)}
          </span>
          <span className="sr-only">
            {label} {countdownWords(Math.ceil(left / 60000) * 60000)}
          </span>
        </>
      )}
    </span>
  );
}
