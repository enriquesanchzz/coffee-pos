"use client";

import Link from "next/link";
import { Minus, PawPrint, Plus, Star } from "lucide-react";
import { starsText } from "@/lib/reviews-shared";
import type { StoreProduct } from "@/lib/online-store";
import { cn, formatStorePrice } from "@/lib/utils";
import { flyToCart } from "./cart-fly";
import { productBadge, productMeta, quickAddVariant, tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { PillBadge } from "./pill-badge";
import { FavoriteButton } from "./favorite-button";
import { FlashCountdown } from "./flash-countdown";
import { FEW_LEFT } from "@/lib/flash-sales-shared";

// Tarjeta del catálogo: blanca, con la foto sobre el color de su categoría
// (lib/store-look.ts tintClass; el fondo blanco de la foto se funde con él),
// "Pieza única" o "Segunda mano" si aplica (productBadge) y el corazón;
// debajo, tipo y talla completos (productMeta), el nombre en máximo 2 líneas,
// el precio (con oferta, el anterior tachado) y abajo la acción:
//   - una sola presentación con existencias: "Agregar"; ya en el
//     carrito, − cantidad + (el + solo si hay más de una pieza);
//   - varias presentaciones: "Ver opciones" (se elige en el detalle);
//   - sin existencias: "Agotado".
// La foto y el nombre llevan al detalle.
export function ProductCard({
  product,
  onAdded,
  onFavorite,
  eager = false,
  className,
  testId = "tarjeta-producto",
}: {
  product: StoreProduct;
  onAdded?: (message: string) => void;
  onFavorite?: (message: string) => void;
  // Primeras tarjetas (arriba del pliegue): sin carga diferida.
  eager?: boolean;
  className?: string;
  testId?: string;
}) {
  const href = `/tienda/producto/${product.id}`;
  const quick = quickAddVariant(product);
  const inCart = useStoreCart((s) => (quick ? s.lines.find((l) => l.variantId === quick.id)?.quantity ?? 0 : 0));
  const add = useStoreCart((s) => s.add);
  const setQuantity = useStoreCart((s) => s.setQuantity);
  const soldOut = product.variants.every((v) => v.available <= 0);
  const prices = product.variants.map((v) => v.price);
  const min = Math.min(...prices);
  // Con oferta relámpago o precio promocional: el normal, tachado.
  const minList = product.variants.some((v) => v.listPrice !== undefined)
    ? Math.min(...product.variants.map((v) => v.listPrice ?? v.price))
    : null;
  const tint = tintClass(product.tint);
  const badge = productBadge(product);
  const meta = productMeta(product);

  return (
    <li className={cn("pdp-sube pdp-toca flex flex-col rounded-pdp-card bg-pdp-surface p-2 pb-2.5", className)} data-testid={testId}>
      <div className="relative">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="block h-[150px] md:h-[220px]">
          <span className={cn("flex h-full w-full items-center justify-center overflow-hidden rounded-[18px]", tint)}>
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.imageUrl}
                alt=""
                width={320}
                height={336}
                loading={eager ? "eager" : "lazy"}
                className="h-full w-full object-contain p-3 mix-blend-multiply"
              />
            ) : (
              <PawPrint className="h-10 w-10 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
            )}
          </span>
        </Link>
        {product.flash && (
          <PillBadge tone="ink" className="pointer-events-none absolute bottom-2 left-2 font-semibold">
            −{product.flash.percent}%<span className="sr-only"> de descuento</span>
          </PillBadge>
        )}
        {badge && (
          <PillBadge
            tone={badge === "Pieza única" ? "honey" : "plain"}
            className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-48px)] whitespace-nowrap"
          >
            {badge}
          </PillBadge>
        )}
        <FavoriteButton productId={product.id} productName={product.name} onToggled={onFavorite} className="absolute right-0 top-0" />
      </div>
      {meta && <p className="mx-1 mt-2 break-words text-sm leading-[18px] text-pdp-text-2">{meta}</p>}
      <Link href={href} className={cn("mx-1 block rounded-lg", meta ? "mt-1" : "mt-2.5")}>
        <p className="line-clamp-2 min-h-10 break-words text-base font-medium leading-5 text-pdp-ink" title={product.name}>
          {product.name}
        </p>
      </Link>
      {product.rating && (
        <p className="mx-1 mt-1 flex items-center gap-1 text-[13px] text-pdp-text-2" data-testid="tarjeta-estrellas">
          <Star className="h-3.5 w-3.5 fill-pdp-honey text-pdp-caramel-dark" strokeWidth={1.75} aria-hidden="true" />
          <span className="sr-only">{starsText(product.rating.average)}, </span>
          <span aria-hidden="true">{product.rating.average.toLocaleString("es-MX", { maximumFractionDigits: 1 })}</span>
          <span>({product.rating.count === 1 ? "1 opinión" : `${product.rating.count} opiniones`})</span>
        </p>
      )}
      <p className="mx-1 mt-1 text-[22px] font-bold leading-6 tabular-nums text-pdp-ink">
        {prices.length > 1 && Math.max(...prices) !== min ? <span className="text-sm font-medium">Desde </span> : null}
        {minList !== null && minList !== min && (
          <s className="mr-1.5 text-base font-medium text-pdp-text-2">
            <span className="sr-only">Antes </span>
            {formatStorePrice(minList)}
          </s>
        )}
        {minList !== null && <span className="sr-only">Ahora </span>}
        {formatStorePrice(min)}
      </p>
      {product.flash && !soldOut && (
        <p className="mx-1 mt-0.5 flex flex-col text-[13px] font-semibold text-pdp-ink" data-testid="tarjeta-oferta">
          <FlashCountdown endsAt={product.flash.endsAt} />
          {product.flash.remaining !== null && product.flash.remaining <= FEW_LEFT && (
            <span className="font-medium text-pdp-text-2">
              {product.flash.remaining === 1 ? "Queda 1 en oferta" : `Quedan ${product.flash.remaining} en oferta`}
            </span>
          )}
        </p>
      )}

      <div className="mt-auto pt-2.5">
        {soldOut ? (
          <p className="flex h-12 items-center justify-center rounded-pdp-btn bg-pdp-bg text-base font-medium text-pdp-text-2">
            Agotado
          </p>
        ) : !quick ? (
          <Link
            href={href}
            aria-label={`Ver opciones de ${product.name}`}
            className="flex h-12 items-center justify-center rounded-pdp-btn border-2 border-pdp-ink bg-pdp-surface text-[17px] font-semibold text-pdp-ink hover:bg-pdp-bg"
          >
            Ver opciones
          </Link>
        ) : inCart === 0 ? (
          <button
            type="button"
            aria-label={`Agregar al carrito: ${product.name}`}
            onClick={() => {
              add(quick.id, 1);
              flyToCart(product.imageUrl);
              onAdded?.(`${product.name}: agregado a tu carrito.`);
            }}
            className="flex h-12 w-full items-center justify-center rounded-pdp-btn bg-pdp-ink px-3 text-[17px] font-semibold text-pdp-surface"
          >
            Agregar
          </button>
        ) : (
          <InCartControl
            name={product.name}
            quantity={inCart}
            // El + solo existe si hay más de una pieza; se apaga al llegar al tope.
            showPlus={quick.available > 1}
            canAddMore={inCart < quick.available}
            onMinus={() => {
              setQuantity(quick.id, inCart - 1);
              onAdded?.(inCart - 1 === 0 ? `${product.name}: quitado de tu carrito.` : `${product.name}: ${inCart - 1} en tu carrito.`);
            }}
            onPlus={() => {
              add(quick.id, 1);
              onAdded?.(`${product.name}: ${inCart + 1} en tu carrito.`);
            }}
          />
        )}
      </div>
    </li>
  );
}

// Ya en el carrito: píldora miel con − cantidad +.
function InCartControl({
  name,
  quantity,
  showPlus,
  canAddMore,
  onMinus,
  onPlus,
}: {
  name: string;
  quantity: number;
  showPlus: boolean;
  canAddMore: boolean;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const circle = "inline-flex h-9 w-9 items-center justify-center rounded-full bg-pdp-ink text-pdp-surface group-disabled:opacity-30";
  return (
    <div role="group" aria-label={`${name} en tu carrito`} className="flex h-12 items-center justify-between rounded-pdp-btn bg-pdp-honey px-0.5">
      <button
        type="button"
        onClick={onMinus}
        aria-label={quantity === 1 ? `Quitar ${name} del carrito` : `Quitar uno de ${name}`}
        className="group inline-flex h-11 w-11 items-center justify-center rounded-full"
      >
        <span className={circle}>
          <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
      </button>
      <span className="min-w-0 truncate px-1 text-[17px] font-semibold tabular-nums text-pdp-ink">
        {showPlus ? quantity : "Agregado"}
        <span className="sr-only">{showPlus ? " en tu carrito" : " a tu carrito"}</span>
      </span>
      {showPlus ? (
        <button
          type="button"
          onClick={onPlus}
          disabled={!canAddMore}
          aria-label={canAddMore ? `Agregar otro ${name}` : `${name}: ya tienes todas las piezas`}
          className="group inline-flex h-11 w-11 items-center justify-center rounded-full disabled:cursor-not-allowed"
        >
          <span className={circle}>
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </span>
        </button>
      ) : (
        <span className="h-11 w-11" aria-hidden="true" />
      )}
    </div>
  );
}
