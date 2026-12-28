import Link from "next/link";
import type { InventoryOverviewItem } from "@/lib/inventory";
import { stockStatusLabel } from "@/lib/stock-status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn, unitLabel } from "@/lib/utils";

// "Insumos con stock bajo" del Resumen de Administración y de Compras (S6):
// unidad legible ("pza", no "PIEZA"), "negativo" como en Inventario, texto
// de al menos 12 px y "Pedir" abre la orden con el insumo ya elegido.
export function LowStockCard({ items }: { items: InventoryOverviewItem[] }) {
  if (items.length === 0) return null;
  return (
    <Card data-testid="stock-bajo">
      <CardHeader>
        <CardTitle>Insumos con stock bajo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-words">{item.name}</span>
              {item.storageLocation && <span className="break-words text-xs text-muted-foreground">📍 {item.storageLocation}</span>}
              <Badge variant={item.isOut ? "destructive" : "warning"} className="text-xs">
                {stockStatusLabel(item.quantity)}
              </Badge>
            </div>
            <div className="flex flex-shrink-0 items-center gap-3">
              <span className={cn("text-sm", item.quantity < 0 ? "font-medium text-destructive" : "text-muted-foreground")}>
                {new Intl.NumberFormat("es-MX").format(item.quantity)} {unitLabel(item.baseUnit)}
              </span>
              <Link
                href={`/compras/nueva?insumo=${encodeURIComponent(item.id)}`}
                aria-label={`Pedir ${item.name}`}
                className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}
              >
                Pedir
              </Link>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
