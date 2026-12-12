"use client";

import { Bell, BellOff } from "lucide-react";
import { useOnlineOrders } from "@/components/layout/online-orders-context";
import { cn } from "@/lib/utils";

// Sonido al llegar un pedido en línea: opcional y por dispositivo (cada
// caja decide). Al prenderlo suena una vez para probar el volumen.
export function OrderSoundToggle({ className }: { className?: string }) {
  const { soundOn, setSoundOn } = useOnlineOrders();
  const Icon = soundOn ? Bell : BellOff;
  return (
    <label className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm", className)}>
      <input
        type="checkbox"
        className="h-4 w-4"
        checked={soundOn}
        onChange={(e) => setSoundOn(e.target.checked)}
      />
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      Sonar al llegar un pedido (en este dispositivo)
    </label>
  );
}
