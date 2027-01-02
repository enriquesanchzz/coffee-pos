"use client";

import { ChevronUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { COMPLEMENT_MANUAL_MAX } from "@/lib/complements-shared";

export type ComplementOption = { id: string; name: string; categoryName: string };

// "Se llevan bien" de la página del producto, elegido a mano y en orden
// (docs/venta-complementaria.md).
export function ComplementPicker({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: ComplementOption[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const nameOf = (productId: string) => options.find((o) => o.id === productId)?.name ?? "Producto que ya no está en la tienda";
  const full = value.length >= COMPLEMENT_MANUAL_MAX;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>Se llevan bien (opcional)</Label>
      {value.length > 0 && (
        <ol className="flex flex-col divide-y divide-border rounded-md border border-border">
          {value.map((productId, i) => (
            <li key={productId} className="flex items-center gap-1 py-1 pl-3 pr-1 text-sm">
              <span className="min-w-0 flex-1 break-words">{nameOf(productId)}</span>
              {i > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 w-11 flex-shrink-0 p-0"
                  aria-label={`Subir ${nameOf(productId)}`}
                  onClick={() => onChange([...value.slice(0, i - 1), productId, value[i - 1], ...value.slice(i + 1)])}
                >
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-11 flex-shrink-0 p-0"
                aria-label={`Quitar ${nameOf(productId)}`}
                onClick={() => onChange(value.filter((v) => v !== productId))}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {!full && (
        <Combobox
          id={id}
          value={null}
          placeholder="Busca un producto"
          options={options.filter((o) => !value.includes(o.id)).map((o) => ({ value: o.id, label: o.name, description: o.categoryName }))}
          onChange={(productId) => productId && onChange([...value, productId])}
        />
      )}
      <span className="text-xs text-muted-foreground">
        Hasta {COMPLEMENT_MANUAL_MAX}, en ese orden. Sin elegir, salen los que tus clientes de verdad compran junto con este; si no hay, no
        sale nada.
      </span>
    </div>
  );
}
