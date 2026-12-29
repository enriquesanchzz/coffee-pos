"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MessageCircle, PawPrint, RefreshCw, Store, Truck } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { cn, formatCurrency } from "@/lib/utils";
import { descriptionBlocks } from "@/lib/store-text";
import { productCategoryLinks, tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { PillBadge } from "./pill-badge";
import { QuantityStepper } from "./quantity-stepper";
import { FavoriteButton } from "./favorite-button";
import { StoreCrumbs } from "./store-crumbs";
import { BackButton } from "./back-button";
import { ProductSheet } from "./product-sheet";
import { StockAlertForm } from "./stock-alert-form";
import { ComplementRow } from "./complement-row";
import { ProductViewTracker } from "./store-analytics";
import { FlashCountdown } from "./flash-countdown";
import type { SizeGuideRow } from "@/lib/store-sheet";

// Todo desde la configuración (Regla 0): formas de entrega encendidas,
// costo, envío gratis y zona.
export type StoreProductDelivery = {
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  storeAddress: string | null;
  // El costo más bajo de las zonas; deliveryFeeVaries: "Envío desde $X".
  deliveryFee: number;
  deliveryFeeVaries: boolean;
  freeDeliveryFrom: number | null;
  // El envío gratis cambia según la zona.
  freeDeliveryVaries?: boolean;
  deliveryArea: string | null;
  // "al recibir" / "al recoger" (payMomentPhrase).
  payMoment: string;
};

// Confianza junto al botón de compra: los días de cambio de los Términos y
// WhatsApp con el producto ya escrito.
export type StoreProductHelp = { returns: string; whatsappHref: string | null };

export function StoreProductView({
  product,
  delivery,
  sizeGuide,
  help,
  customer = null,
  complements = [],
}: {
  product: StoreProduct;
  delivery: StoreProductDelivery;
  sizeGuide: SizeGuideRow[];
  help: StoreProductHelp;
  // Cliente con sesión de la tienda: llena "Avísame cuando llegue".
  customer?: { name: string; phone: string | null } | null;
  // "Combínalo con" (lib/complements.ts).
  complements?: StoreProduct[];
}) {
  const firstAvailable = product.variants.find((v) => v.available > 0) ?? product.variants[0];
  const [variantId, setVariantId] = useState(firstAvailable.id);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [favMessage, setFavMessage] = useState("");
  const add = useStoreCart((s) => s.add);
  const inCart = useStoreCart((s) => s.lines.find((l) => l.variantId === variantId)?.quantity ?? 0);
  const variant = product.variants.find((v) => v.id === variantId) ?? firstAvailable;
  const maxMore = Math.max(0, variant.available - inCart);
  const showVariantChip = product.variants.length === 1 && variant.name.trim().toLowerCase() !== "única";

  return (
    <div className="relative">
      {/* Arriba de todo: sobre la foto en el celular, encima en escritorio.
          Regresa con el historial para conservar búsqueda y filtros. */}
      <BackButton
        label="Seguir viendo"
        fallbackHref="/tienda"
        className="absolute left-0 top-5 z-10 min-[900px]:static min-[900px]:mt-5"
      />
      <div className="-mx-5 grid grid-cols-[minmax(0,1fr)] gap-0 min-[900px]:mx-0 min-[900px]:mt-4 min-[900px]:grid-cols-2 min-[900px]:gap-10">
        {/* Galería: se desliza con el dedo; flechas en escritorio. */}
        <div className="relative">
          <PhotoCarousel name={product.name} images={product.images} tint={tintClass(product.tint)} />
        </div>

        {/* Información */}
        <div className="flex min-w-0 flex-col gap-4 px-5 pb-28 pt-6 min-[900px]:px-0 min-[900px]:pb-0 min-[900px]:pt-2">
          <StoreCrumbs
            className="-mb-2 -mt-3"
            items={[
              { label: "Tienda", href: "/tienda" },
              ...productCategoryLinks(product),
              { label: product.name },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <PillBadge tone="plain" className={tintClass(product.tint)}>
              {product.subcategory ?? product.categoryShort}
            </PillBadge>
            {showVariantChip && <PillBadge>{variant.name}</PillBadge>}
          </div>
          <div>
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-[26px] font-semibold leading-tight">{product.name}</h1>
              <FavoriteButton productId={product.id} productName={product.name} onToggled={setFavMessage} className="-mr-1.5 -mt-1 flex-shrink-0" bordered />
            </div>
            <p className="sr-only" role="status">
              {favMessage}
            </p>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
              {variant.listPrice !== undefined && (
                <s className="text-lg font-medium tabular-nums text-pdp-text-2">
                  <span className="sr-only">Antes </span>
                  {formatCurrency(variant.listPrice)}
                </s>
              )}
              <span className="text-[28px] font-bold tabular-nums">
                {variant.listPrice !== undefined && <span className="sr-only">Ahora </span>}
                {formatCurrency(variant.price)}
              </span>
              <span className="text-sm text-pdp-text-2">MXN · pagas {delivery.payMoment}</span>
            </p>
            {product.flash && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-pdp-honey px-3 py-2 text-sm text-pdp-ink" data-testid="ficha-oferta">
                <span className="font-semibold">
                  {product.flash.name} · −{product.flash.percent}%
                </span>
                <FlashCountdown endsAt={product.flash.endsAt} className="font-semibold" />
                {product.flash.remaining !== null && (
                  <span>
                    {product.flash.remaining === 1 ? "Queda 1 pieza en oferta" : `Quedan ${product.flash.remaining} piezas en oferta`}
                  </span>
                )}
              </div>
            )}
          </div>
          <ProductSheet product={product} variant={variant} sizeGuide={sizeGuide} />
          {product.kitPieces && product.kitPieces.length > 0 && (
            <div className="rounded-lg border border-border p-3 text-sm">
              <h2 className="font-medium">Este kit trae</h2>
              <ul className="mt-1 list-disc pl-5">
                {product.kitPieces.map((p) => (
                  <li key={p.label}>{p.quantity > 1 ? `${p.quantity} × ${p.label}` : p.label}</li>
                ))}
              </ul>
            </div>
          )}
          {product.description && <ProductDescription text={product.description} />}

          {product.variants.length > 1 && product.variantProperties && product.variantProperties.length > 0 && (
            <p className="-mb-2 text-sm font-semibold" id="opcion-titulo">
              {product.variantProperties.join(" · ")}
            </p>
          )}
          {product.variants.length > 1 && (
            <div
              role="group"
              aria-label={product.variantProperties?.length ? product.variantProperties.join(" y ") : "Opción"}
              className="flex flex-wrap gap-2"
            >
              {product.variants.map((v) => {
                const active = v.id === variantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setVariantId(v.id);
                      setQuantity(1);
                      setAdded(false);
                    }}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-full border-2 px-4 text-sm font-medium text-pdp-ink",
                      active ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
                    )}
                  >
                    {v.available > 0 ? v.name : `${v.name} · agotado`}
                  </button>
                );
              })}
            </div>
          )}

          {(delivery.pickupEnabled || delivery.deliveryEnabled) && (
            <div className={cn("grid gap-3", delivery.pickupEnabled && delivery.deliveryEnabled && "grid-cols-2")}>
              {delivery.pickupEnabled && (
                <div className="flex flex-col gap-1 rounded-[18px] bg-pdp-surface p-3">
                  <Store className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                  <p className="text-sm font-semibold">Recoge en tienda</p>
                  {delivery.storeAddress && <p className="text-sm text-pdp-text-2">{delivery.storeAddress}</p>}
                </div>
              )}
              {delivery.deliveryEnabled && (
                <div className="flex flex-col gap-1 rounded-[18px] bg-pdp-surface p-3">
                  <Truck className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                  <p className="text-sm font-semibold">A domicilio</p>
                  <p className="text-sm text-pdp-text-2">
                    {delivery.deliveryArea ? `Te lo llevamos en ${delivery.deliveryArea}` : "Te lo llevamos"}
                  </p>
                  <p className="text-sm">
                    {delivery.deliveryFee > 0 || delivery.deliveryFeeVaries ? (
                      <>
                        Envío {delivery.deliveryFeeVaries ? "desde " : ""}
                        <span className="font-semibold tabular-nums">{formatCurrency(delivery.deliveryFee)}</span>
                        {delivery.freeDeliveryFrom !== null && (
                          <>
                            {" "}
                            · Gratis desde{" "}
                            <span className="font-semibold tabular-nums">{formatCurrency(delivery.freeDeliveryFrom)}</span>
                            {delivery.freeDeliveryVaries && " según tu zona"}
                          </>
                        )}
                      </>
                    ) : (
                      <span className="font-semibold">Envío gratis</span>
                    )}
                  </p>
                </div>
              )}
            </div>
          )}

          {variant.available <= 0 ? (
            <StockAlertForm
              variantId={variant.id}
              label={product.variants.length > 1 ? `${product.name} (${variant.name})` : product.name}
              customer={customer}
            />
          ) : (
            <>
              {/* Sin mostrar cuántas hay: solo lo que ya lleva en su carrito. */}
              {inCart > 0 && <p className="text-sm text-pdp-text-2">{inCart} en tu carrito</p>}
              {/* Fila de compra: fija abajo en el celular. */}
              <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-pdp-border bg-pdp-bg px-5 py-3 min-[900px]:static min-[900px]:border-0 min-[900px]:bg-transparent min-[900px]:p-0">
                <QuantityStepper
                  value={quantity}
                  canDecrement={quantity > 1}
                  canIncrement={quantity < maxMore}
                  onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
                  onIncrement={() => setQuantity((q) => Math.min(maxMore, q + 1))}
                />
                <button
                  type="button"
                  className="h-14 flex-1 rounded-full bg-pdp-ink px-5 text-base font-semibold text-pdp-surface disabled:opacity-40"
                  disabled={maxMore <= 0}
                  onClick={() => {
                    add(variant.id, Math.min(quantity, maxMore));
                    setQuantity(1);
                    setAdded(true);
                  }}
                >
                  {maxMore <= 0 ? "Ya tienes todas en tu carrito" : "Agregar al carrito"}
                </button>
              </div>
            </>
          )}

          {added && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] bg-pdp-honey p-3 text-sm font-medium">
              <span>Agregado a tu carrito.</span>
              <Link href="/tienda/carrito" className="inline-flex h-11 items-center rounded-full bg-pdp-ink px-4 font-semibold text-pdp-surface">
                Ver carrito
              </Link>
            </div>
          )}

          <div className="flex flex-col gap-1 border-t border-pdp-border pt-3 text-sm" data-testid="ficha-confianza">
            <p className="flex items-start gap-2">
              <RefreshCw className="mt-0.5 h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
              <span>{help.returns}</span>
            </p>
            <div className="flex flex-wrap gap-x-5">
              <Link href="/terminos" className="inline-flex min-h-11 items-center underline underline-offset-4">
                Ver términos y cambios
              </Link>
              {help.whatsappHref && (
                <a
                  href={help.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"
                >
                  <MessageCircle className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Pregunta por este producto
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
      <ProductViewTracker productId={product.id} />
      <div className="mt-10">
        <ComplementRow title="Combínalo con" products={complements} testId="combinalo-con" />
      </div>
    </div>
  );
}

// Descripción: en el celular, si es larga, se ve el principio con
// "Ver más"; en escritorio, completa.
const LONG_DESCRIPTION = 320;
function ProductDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > LONG_DESCRIPTION;
  const collapsed = long && !expanded;
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        id="descripcion-producto"
        className={cn(
          "relative flex flex-col gap-2 text-[15px] leading-relaxed",
          collapsed && "max-[899px]:max-h-[8.5rem] max-[899px]:overflow-hidden"
        )}
      >
        {descriptionBlocks(text).map((b, i) => (
          <p key={i}>
            {b.heading && <strong className="font-semibold">{b.heading}: </strong>}
            {b.body}
          </p>
        ))}
        {collapsed && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-pdp-bg to-transparent min-[900px]:hidden"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="descripcion-producto"
          onClick={() => setExpanded((e) => !e)}
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-[15px] font-semibold text-pdp-ink underline underline-offset-4 min-[900px]:hidden"
        >
          {expanded ? "Ver menos" : "Ver más"}
        </button>
      )}
    </div>
  );
}

// Fotos del producto: carrusel con scroll-snap (deslizar en el celular o con
// el trackpad), puntos y flechas para ir a una foto. Cada foto va sin
// filtros sobre blanco, dentro del marco de color.
function PhotoCarousel({ name, images, tint }: { name: string; images: string[]; tint: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const many = images.length > 1;

  function goTo(i: number) {
    const el = scroller.current;
    if (!el) return;
    const next = Math.max(0, Math.min(images.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className={cn("relative h-[400px] overflow-hidden rounded-b-[40px] min-[900px]:aspect-square min-[900px]:h-auto min-[900px]:rounded-[32px]", tint)}>
      {images.length === 0 ? (
        <PawPrint className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
      ) : (
        <div
          ref={scroller}
          tabIndex={many ? 0 : undefined}
          role={many ? "group" : undefined}
          aria-roledescription={many ? "carrusel" : undefined}
          aria-label={many ? `Fotos de ${name}` : undefined}
          onScroll={(e) => {
            const el = e.currentTarget;
            setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
          }}
          className="pdp-scroll-x absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain focus-visible:outline-offset-[-4px]"
        >
          {images.map((url, i) => (
            <div key={url} className={cn("h-full w-full flex-shrink-0 snap-center p-3", many && "pb-11")}>
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-[30px] bg-pdp-surface min-[900px]:rounded-[24px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={many ? `${name}, foto ${i + 1} de ${images.length}` : name}
                  width={600}
                  height={600}
                  loading={i === 0 ? "eager" : "lazy"}
                  draggable={false}
                  className="h-full w-full object-contain p-6"
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {many && (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            className="absolute left-5 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-pdp-border bg-pdp-surface text-pdp-ink disabled:opacity-0 min-[900px]:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Foto siguiente"
            disabled={index === images.length - 1}
            onClick={() => goTo(index + 1)}
            className="absolute right-5 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-pdp-border bg-pdp-surface text-pdp-ink disabled:opacity-0 min-[900px]:inline-flex"
          >
            <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
          <ul className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center" aria-label="Fotos">
            {images.map((url, i) => (
              <li key={url}>
                <button
                  type="button"
                  aria-label={`Ver foto ${i + 1}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => goTo(i)}
                  className="inline-flex h-11 min-w-6 items-center justify-center px-1"
                >
                  <span className={cn("block h-1.5 rounded-full bg-pdp-ink", i === index ? "w-[22px]" : "w-1.5 opacity-30")} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
