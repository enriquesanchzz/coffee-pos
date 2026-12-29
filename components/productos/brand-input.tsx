"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND_LENGTH } from "@/lib/product-brand";

// Marca del producto (Pet Shop), con las que ya se usan como sugerencia.
export function BrandInput({
  id,
  value,
  onChange,
  brands,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  brands: string[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>Marca (opcional)</Label>
      <Input
        id={id}
        list={`${id}-opciones`}
        maxLength={BRAND_LENGTH}
        autoComplete="off"
        className="max-w-xs"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={`${id}-opciones`}>
        {brands.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <p className="text-xs text-muted-foreground">La del fabricante. Sale en la ficha y en el filtro &quot;Marca&quot; de la tienda.</p>
    </div>
  );
}
