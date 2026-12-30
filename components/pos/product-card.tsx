"use client";

import { Coffee, PawPrint } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import type { CatalogProduct } from "@/lib/catalog";
import { CATEGORY_ICONS } from "@/components/productos/category-icon-picker";
import { piecesLabel } from "@/lib/pos-quick";

// Etiqueta corta sobre la foto (existencias, promoción).
const TAG = "rounded-full border px-2 py-0.5 text-xs font-semibold leading-4";

// Tarjeta de producto: foto (o el ícono de su categoría sobre un tinte),
// nombre en dos líneas, precio y cuántas piezas ya van en la cuenta. Es un
// botón completo: abre las opciones o agrega con un toque (lib/pos-quick.ts).
// Un producto sin existencia se atenúa pero sigue seleccionable — el conteo
// puede estar desfasado.
export function ProductCard({
  product,
  inCart = 0,
  onSelectProduct,
}: {
  product: CatalogProduct;
  // Piezas de este producto en la cuenta (todas sus presentaciones).
  inCart?: number;
  onSelectProduct: (product: CatalogProduct) => void;
}) {
  const prices = product.variants.map((v) => v.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
  const hasPriceRange = minPrice !== maxPrice;
  const onPromo = product.variants.some((v) => v.regularPrice !== undefined);
  // Pet Shop: "Pieza única" / "Quedan N" (si tiene una sola presentación).
  const pieces = product.variants.length === 1 ? piecesLabel(product.variants[0].stock) : null;
  const Icon =
    (product.categoryIcon ? CATEGORY_ICONS[product.categoryIcon] : undefined) ??
    (product.businessUnit === "PET_SHOP" ? PawPrint : Coffee);

  return (
    <button
      type="button"
      data-testid="tarjeta-pos"
      onClick={() => onSelectProduct(product)}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-2xl border-2 bg-card p-1.5 pb-2.5 text-left text-foreground transition-colors motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
        inCart > 0 ? "border-primary" : "border-border hover:border-primary/50"
      )}
    >
      <span className="relative block h-[108px] w-full flex-shrink-0 overflow-hidden rounded-xl bg-primary/10">
        <span className={cn("flex h-full w-full items-center justify-center", product.outOfStock && "opacity-50")}>
          {product.imageUrl ? (
            // Imagen por URL externa — no hay storage de archivos configurado.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" loading="lazy" className="h-full w-full object-contain p-1.5" />
          ) : (
            <Icon className="h-12 w-12" strokeWidth={1.5} aria-hidden="true" />
          )}
        </span>
        <span className="absolute left-1.5 top-1.5 flex flex-col items-start gap-1">
          {product.outOfStock ? (
            <span className={cn(TAG, "border-border bg-background")}>Sin stock</span>
          ) : (
            pieces && (
              <span data-testid="etiqueta-piezas" className={cn(TAG, "border-warning/50 bg-warning-muted")}>
                {pieces}
              </span>
            )
          )}
          {onPromo && <span className={cn(TAG, "border-primary/40 bg-background")}>Promo</span>}
        </span>
        {inCart > 0 && (
          <span
            data-testid="tarjeta-cantidad"
            className="absolute right-1.5 top-1.5 inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-2 text-sm font-semibold tabular-nums text-primary-foreground"
          >
            {inCart}
            <span className="sr-only"> en la cuenta</span>
          </span>
        )}
      </span>
      <span className="mx-1.5 line-clamp-2 h-10 break-words text-base font-medium leading-5" title={product.name}>
        {product.name}
      </span>
      <span className="mx-1.5 flex flex-wrap items-baseline gap-x-1.5 leading-tight tabular-nums">
        {hasPriceRange && <span className="text-sm text-muted-foreground">Desde</span>}
        <span className="text-lg font-bold leading-6">{formatCurrency(minPrice)}</span>
        {onPromo && (
          <s className="text-sm text-muted-foreground">
            <span className="sr-only">Antes </span>
            {formatCurrency(Math.min(...product.variants.map((v) => v.regularPrice ?? v.price)))}
          </s>
        )}
      </span>
    </button>
  );
}
