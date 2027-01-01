"use client";

import { Coffee, Package } from "lucide-react";
import { Chip } from "@/components/layout/module-screen";
import { productStock } from "@/lib/product-stock";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { cn, formatCurrency } from "@/lib/utils";

// Fondos suaves de las fotos, alternados.
const TINTS = ["bg-destructive/10", "bg-warning-muted", "bg-success-muted"];

export function ProductCard({
  product,
  index,
  onSelect,
}: {
  product: RecipeOverviewProduct;
  index: number;
  onSelect: (product: RecipeOverviewProduct) => void;
}) {
  const prices = product.variants.filter((v) => v.isActive).map((v) => v.price);
  const from = Math.min(...prices);
  const stock = productStock(product);
  const Icon = product.type === "RECETA" ? Coffee : Package;

  return (
    <button
      type="button"
      data-testid="tarjeta-admin"
      onClick={() => onSelect(product)}
      className="flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-2 pb-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <span className={cn("flex aspect-[5/4] w-full items-center justify-center overflow-hidden rounded-xl", TINTS[index % TINTS.length])}>
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL externa libre, sin dominio fijo que optimizar.
          <img src={product.imageUrl} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
        ) : (
          <Icon className="h-10 w-10" aria-hidden="true" />
        )}
      </span>
      <span className="flex flex-1 flex-col justify-between gap-1 px-1.5">
        <span className="break-words text-base font-medium leading-5">{product.name}</span>
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-base font-semibold tabular-nums">
            {prices.length === 0 ? "Sin variantes activas" : `${from < Math.max(...prices) ? "Desde " : ""}${formatCurrency(from)}`}
          </span>
          {!product.isActive ? (
            <Chip tone="plain">Inactivo</Chip>
          ) : stock === "receta" ? (
            <span className="text-sm text-muted-foreground">Con receta</span>
          ) : stock === 0 ? (
            <Chip tone="alert">Agotado</Chip>
          ) : stock !== null ? (
            <span className="text-sm text-muted-foreground tabular-nums">
              {stock === 1 ? "Queda" : "Quedan"} {stock}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
