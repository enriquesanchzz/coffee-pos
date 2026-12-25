"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { launchCountdownParts } from "@/lib/store-launch";

// Cuenta regresiva a la apertura de la tienda (lib/store-launch.ts). Se pinta
// después de montar (el reloj del servidor y el del navegador no coinciden
// al segundo). Al llegar a cero vuelve a pedir la página: ya abierta, la
// portada es el catálogo.
export function LaunchCountdown({ launchAt }: { launchAt: number }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const refreshed = useRef(false);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const left = now === null ? null : launchAt - now;
  useEffect(() => {
    if (left !== null && left <= 0 && !refreshed.current) {
      refreshed.current = true;
      router.refresh();
    }
  }, [left, router]);

  const parts = launchCountdownParts(left ?? 0);
  const boxes = [
    { value: parts.days, label: parts.days === 1 ? "día" : "días" },
    { value: parts.hours, label: parts.hours === 1 ? "hora" : "horas" },
    { value: parts.minutes, label: "min" },
    { value: parts.seconds, label: "seg" },
  ];
  const words = `Faltan ${parts.days} ${parts.days === 1 ? "día" : "días"}, ${parts.hours} ${parts.hours === 1 ? "hora" : "horas"} y ${parts.minutes} ${parts.minutes === 1 ? "minuto" : "minutos"}`;

  return (
    <div data-testid="cuenta-apertura">
      <div className={left === null ? "invisible" : undefined} aria-hidden="true">
        {left !== null && left <= 0 ? (
          <p className="text-2xl font-semibold text-pdp-honey">¡Ya abrimos!</p>
        ) : (
          <ol className="grid max-w-md grid-cols-4 gap-2 sm:gap-3">
            {boxes.map((b) => (
              <li key={b.label} className="flex flex-col items-center rounded-2xl bg-white/10 px-1 py-3 sm:py-4">
                <span className="text-[32px] font-semibold leading-none tabular-nums text-pdp-surface sm:text-[44px]">
                  {String(b.value).padStart(2, "0")}
                </span>
                <span className="mt-1 text-xs uppercase tracking-[0.1em] text-pdp-honey">{b.label}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {/* Se lee por minuto, no cada segundo. */}
      <p className="sr-only">{left === null ? "" : left <= 0 ? "Ya abrimos" : words}</p>
    </div>
  );
}
