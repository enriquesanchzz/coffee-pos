"use client";

import { useOnlineOrders } from "@/components/layout/online-orders-context";
import { cn } from "@/lib/utils";

// Sonido al llegar un pedido en línea: opcional y por dispositivo (cada
// caja decide). Al prenderlo suena una vez para probar el volumen.
export function OrderSoundToggle({ className }: { className?: string }) {
  const { soundOn, setSoundOn } = useOnlineOrders();
  return (
    <label className={cn("relative inline-flex min-h-11 cursor-pointer items-center gap-2 text-base", className)}>
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 !h-full !w-full cursor-pointer opacity-0"
        checked={soundOn}
        onChange={(e) => setSoundOn(e.target.checked)}
      />
      <span className="sr-only">Sonar al llegar un pedido (en este dispositivo)</span>
      <span aria-hidden="true">{soundOn ? "Con sonido" : "Sin sonido"}</span>
      <span
        aria-hidden="true"
        className="flex h-7 w-12 items-center rounded-full border border-muted-foreground bg-muted p-0.5 peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2"
      >
        <span
          className={cn(
            "h-5 w-5 rounded-full motion-safe:transition-transform",
            soundOn ? "translate-x-5 bg-primary-foreground" : "bg-muted-foreground"
          )}
        />
      </span>
    </label>
  );
}
