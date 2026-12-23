"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { cn, formatCurrency } from "@/lib/utils";
import { useCartStore } from "./cart-store";

// Venta a domicilio en caja: el envío se elige por zona (Administración →
// Envíos) y entra a la cuenta como una línea "Envío a domicilio · <zona>".
// Un pedido de la tienda en línea ya trae el suyo: no se muestra.
export function DeliveryChargePicker({ compact = false }: { compact?: boolean }) {
  const { deliveryZones } = useBusinessSettings();
  const lines = useCartStore((s) => s.lines);
  const fromOnlineOrder = useCartStore((s) => s.onlineOrder !== null);
  const addLine = useCartStore((s) => s.addLine);
  const removeLine = useCartStore((s) => s.removeLine);

  if (deliveryZones.length === 0 || fromOnlineOrder) return null;
  const zoneVariants = new Set(deliveryZones.map((z) => z.variantId));
  const current = lines.find((l) => zoneVariants.has(l.productVariantId)) ?? null;

  function choose(variantId: string) {
    for (const line of useCartStore.getState().lines) {
      if (zoneVariants.has(line.productVariantId)) removeLine(line.lineId);
    }
    const zone = deliveryZones.find((z) => z.variantId === variantId);
    if (!zone) return;
    addLine({
      productVariantId: zone.variantId,
      productName: "Envío a domicilio",
      variantName: zone.name,
      imageUrl: null,
      unitBasePrice: zone.fee,
      modifiers: [],
      extraIngredients: [],
      notes: "",
      businessUnit: "PET_SHOP",
    });
  }

  return (
    <div className={cn("flex flex-col gap-1", compact && "min-w-56 flex-1")}>
      <Label htmlFor="domicilio-envio">Envío</Label>
      <Select
        id="domicilio-envio"
        value={current?.productVariantId ?? ""}
        onChange={(e) => choose(e.target.value)}
        className={cn(compact && "h-11")}
      >
        <option value="">Sin cobro de envío</option>
        {deliveryZones.map((z) => (
          <option key={z.id} value={z.variantId}>
            {z.name} · {formatCurrency(z.fee)}
          </option>
        ))}
      </Select>
    </div>
  );
}
