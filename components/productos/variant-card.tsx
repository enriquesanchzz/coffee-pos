"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { zonedDateKey } from "@/lib/time";
import { expirySummary } from "@/lib/pet-expiry";
import type { RecipeOverviewVariant } from "@/lib/recipes";
import { formatCurrency } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { temperatureLabels } from "./enum-labels";

// Tarjeta de variante — mismo lenguaje visual que ProductCard (rounded-2xl,
// clic para abrir), reemplaza el menú lateral angosto que era VariantNav:
// seleccionar un tamaño/variante ahora es el mismo patrón de tarjetas que
// el resto del drilldown de categoría → producto, no un mecanismo aparte.
export function VariantCard({
  variant,
  onSelect,
}: {
  variant: RecipeOverviewVariant;
  onSelect: (variantId: string) => void;
}) {
  return (
    <Card
      className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl p-4 text-center transition-shadow hover:shadow-md"
      onClick={() => onSelect(variant.id)}
    >
      <p className="text-sm font-semibold leading-tight">{variant.name}</p>
      {variant.temperature && (
        <p className="text-xs text-muted-foreground">{temperatureLabels[variant.temperature]}</p>
      )}
      <p className="text-sm text-muted-foreground">{formatCurrency(variant.price)}</p>
      {variant.stock && <PetStockBadges variant={variant} />}
      {!variant.isActive && (
        <Badge variant="outline" className="text-[10px]">
          inactiva
        </Badge>
      )}
    </Card>
  );
}

// Pet Shop: existencias, caducidad próxima y si le falta código de barras.
function PetStockBadges({ variant }: { variant: RecipeOverviewVariant }) {
  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => setTodayKey(zonedDateKey(new Date())), []);
  const stock = variant.stock!;
  const summary = todayKey ? expirySummary(stock.lots, todayKey) : null;
  return (
    <div className="flex flex-col items-center gap-1">
      <p className={stock.onHand > 0 ? "text-sm font-medium tabular-nums" : "text-sm font-medium text-destructive"}>
        {stock.onHand} {stock.onHand === 1 ? "pieza" : "piezas"}
      </p>
      {summary && summary.expired > 0 && <Badge variant="destructive" className="text-[11px]">{summary.expired} vencidas</Badge>}
      {summary && summary.expired === 0 && summary.soon > 0 && <Badge variant="warning" className="text-[11px]">{summary.soon} por caducar</Badge>}
      {!variant.barcode && <p className="text-xs text-muted-foreground">Sin código</p>}
    </div>
  );
}

export function AddVariantCard({ onClick }: { onClick: () => void }) {
  return (
    <Card
      className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-dashed p-4 text-center text-muted-foreground transition-shadow hover:shadow-md"
      onClick={onClick}
    >
      <Plus className="h-6 w-6" />
      <p className="text-sm font-medium">Agregar variante</p>
    </Card>
  );
}
