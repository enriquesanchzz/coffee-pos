"use client";

import { useEffect, useState } from "react";
import { zonedDateKey } from "@/lib/time";
import { expirySummary } from "@/lib/pet-expiry";
import type { RecipeOverviewVariant } from "@/lib/recipes";
import { Badge } from "@/components/ui/badge";

// Pet Shop: existencias, caducidad próxima y si le falta código de barras.
export function PetStockBadges({ variant }: { variant: RecipeOverviewVariant }) {
  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => setTodayKey(zonedDateKey(new Date())), []);
  const stock = variant.stock!;
  const summary = todayKey ? expirySummary(stock.lots, todayKey) : null;
  return (
    <div className="flex flex-col items-center max-md:items-start gap-1">
      <p className={stock.onHand > 0 ? "text-sm font-medium tabular-nums" : "text-sm font-medium text-destructive"}>
        {stock.onHand} {stock.onHand === 1 ? "pieza" : "piezas"}
      </p>
      {summary && summary.expired > 0 && <Badge variant="destructive" className="text-[11px]">{summary.expired} vencidas</Badge>}
      {summary && summary.expired === 0 && summary.soon > 0 && <Badge variant="warning" className="text-[11px]">{summary.soon} por caducar</Badge>}
      {!variant.barcode && <p className="text-xs text-muted-foreground">Sin código</p>}
    </div>
  );
}
