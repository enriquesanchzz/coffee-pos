"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { launchCountdownParts } from "@/lib/store-launch";

// Al llegar la hora de apertura (lib/store-launch.ts) vuelve a pedir la
// página: ya abierta, la portada es el catálogo. Con `paused` espera, para no
// borrar lo que alguien está escribiendo. Si el reloj del celular va
// adelantado, la tienda aún no abre: se vuelve a intentar cada 15 segundos.
const RETRY_MS = 15_000;

export function useLaunchRefresh(launchAt: number | null, paused: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (launchAt === null || paused) return;
    let last = 0;
    const check = () => {
      const now = Date.now();
      if (now < launchAt || now - last < RETRY_MS) return;
      last = now;
      router.refresh();
    };
    check();
    const id = window.setInterval(check, 1000);
    return () => window.clearInterval(id);
  }, [launchAt, paused, router]);
}

// Cuenta regresiva en días, horas y minutos. Se pinta después de montar (el
// reloj del servidor y el del navegador no coinciden).
export function LaunchCountdown({ launchAt }: { launchAt: number }) {
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setMinutesLeft(Math.max(0, Math.floor((launchAt - Date.now()) / 60_000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [launchAt]);

  const { days, hours, minutes } = launchCountdownParts((minutesLeft ?? 0) * 60_000);
  const boxes = [
    { value: days, label: days === 1 ? "día" : "días" },
    { value: hours, label: hours === 1 ? "hora" : "horas" },
    { value: minutes, label: "min" },
  ];
  const words = `Faltan ${days} ${boxes[0].label}, ${hours} ${boxes[1].label} y ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;

  return (
    <div data-testid="cuenta-apertura">
      <ol className={`grid grid-cols-3 gap-2.5 ${minutesLeft === null ? "invisible" : ""}`} aria-hidden="true">
        {boxes.map((b, i) => (
          <li key={i} className="flex flex-col items-center rounded-[20px] bg-pdp-ink px-1.5 py-3.5 text-pdp-cream">
            <span className="text-[44px] font-bold leading-[46px] tabular-nums">{b.value}</span>
            <span className="text-base leading-[22px] text-pdp-honey">{b.label}</span>
          </li>
        ))}
      </ol>
      <p className="sr-only">{minutesLeft === null ? "" : words}</p>
    </div>
  );
}
