"use client";

import { useState } from "react";
import { SearchField } from "@/components/layout/search-field";
import { buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { LABEL_SIZES, labelsHref } from "@/lib/label-sizes";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { matchesSearch } from "@/lib/search";

const MAX_ROWS = 30;

// Etiquetas de código de barras: se busca el producto y se imprime una por
// toque, igual que en su variante.
export function LabelsDialog({ products, onClose }: { products: RecipeOverviewProduct[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState<string>(LABEL_SIZES[0].value);
  const rows = products
    .filter((p) => p.isActive)
    .flatMap((p) => p.variants.filter((v) => v.isActive && v.barcode).map((v) => ({ id: v.id, product: p.name, variant: v.name, barcode: v.barcode! })))
    .filter((r) => !query.trim() || r.barcode.includes(query.trim()) || matchesSearch(query, r.product, r.variant));

  return (
    <Dialog open onOpenChange={onClose} title="Etiquetas">
      <div className="flex flex-col gap-4">
        <SearchField label="Buscar etiqueta" placeholder="Producto o código" value={query} onChange={setQuery} />
        <div className="flex flex-col gap-1">
          <Label htmlFor="labels-size">Tamaño</Label>
          <Select id="labels-size" value={size} onChange={(e) => setSize(e.target.value)} className="h-12 text-base">
            {LABEL_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
        {rows.length === 0 ? (
          <p className="text-base text-muted-foreground">Ningún producto con código de barras coincide.</p>
        ) : (
          <ul aria-label="Etiquetas" className="divide-y divide-border">
            {rows.slice(0, MAX_ROWS).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  <span className="block text-base font-medium">{r.product}</span>
                  <span className="block text-sm text-muted-foreground">
                    {r.variant} · {r.barcode}
                  </span>
                </span>
                <a
                  href={labelsHref([{ variantId: r.id, count: 1 }], size)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Imprimir etiqueta de ${r.product} ${r.variant}`}
                  className={buttonVariants({ variant: "outline", className: "min-h-11 flex-shrink-0" })}
                >
                  Imprimir
                </a>
              </li>
            ))}
          </ul>
        )}
        {rows.length > MAX_ROWS && <p className="text-sm text-muted-foreground">Hay {rows.length - MAX_ROWS} más: búscalas por nombre.</p>}
      </div>
    </Dialog>
  );
}
