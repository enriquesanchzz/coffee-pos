"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Banknote, ChevronDown, ChevronLeft, ChevronRight, MessageCircle, PawPrint, ShoppingBag, Store, Truck } from "lucide-react";
import type { StoreProduct, StoreVariant } from "@/lib/online-store";
import type { CartDelivery } from "@/lib/delivery-zones-shared";
import { cn, formatStorePrice } from "@/lib/utils";
import { descriptionBlocks } from "@/lib/store-text";
import { piecesLabel, productCategoryLinks, tintClass } from "@/lib/store-look";
import { MAX_LINE_QUANTITY, useStoreCart } from "./store-cart";
import { FavoriteButton } from "./favorite-button";
import { StoreCrumbs } from "./store-crumbs";
import { BackButton } from "./back-button";
import { hasFitData, hasSheetData, ProductSheet } from "./product-sheet";
import { StockAlertForm } from "./stock-alert-form";
import { PairOffer } from "./complement-row";
import { cartPrimaryButton, hasVariantName } from "./cart-parts";
import { CART_HREF, openCartPanel, useCartLink } from "./store-cart-panel";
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
  cartDelivery,
  sizeGuide,
  help,
  customer = null,
  complement = null,
}: {
  product: StoreProduct;
  delivery: StoreProductDelivery;
  // Zonas para decir "envío gratis" con el mismo cálculo del pedido.
  cartDelivery: CartDelivery;
  sizeGuide: SizeGuideRow[];
  help: StoreProductHelp;
  // Cliente con sesión de la tienda: llena "Avísame cuando llegue".
  customer?: { name: string; phone: string | null } | null;
  // "Los dos juntos" (lib/complements.ts).
  complement?: StoreProduct | null;
}) {
  const firstAvailable = product.variants.find((v) => v.available > 0) ?? product.variants[0];
  const [variantId, setVariantId] = useState(firstAvailable.id);
  const [favMessage, setFavMessage] = useState("");
  const lines = useStoreCart((s) => s.lines);
  const cartCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const openCart = useCartLink(cartCount);
  const variant = product.variants.find((v) => v.id === variantId) ?? firstAvailable;
  const inCart = lines.find((l) => l.variantId === variant.id)?.quantity ?? 0;
  const soldOut = variant.available <= 0;
  const full = !soldOut && inCart >= Math.min(variant.available, MAX_LINE_QUANTITY);
  const points = product.keyPoints.slice(0, KEY_POINTS_SHOWN);
  const morePoints = product.keyPoints.slice(KEY_POINTS_SHOWN);
  const fits = hasFitData(product, variant);
  const hasSheet = hasSheetData(product, variant, sizeGuide) || morePoints.length > 0 || !!product.description;
  const crumbs = [{ label: "Tienda", href: "/tienda" }, ...productCategoryLinks(product), { label: product.name }];
  const buyButton = cn(cartPrimaryButton, "tabular-nums");

  // Se lee el carrito al momento: dos toques seguidos no pasan del tope.
  function addOne(v: StoreVariant) {
    const { lines: now, add } = useStoreCart.getState();
    const has = now.find((l) => l.variantId === v.id)?.quantity ?? 0;
    if (has < Math.min(v.available, MAX_LINE_QUANTITY)) add(v.id, 1);
  }

  return (
    <div data-vista="producto">
      {/* Regresa con el historial para conservar búsqueda y filtros. */}
      <div className="hidden items-center gap-5 pt-1 min-[900px]:flex">
        <BackButton label="Seguir viendo" fallbackHref="/tienda" className="!self-center" />
        <StoreCrumbs className="min-w-0" items={crumbs} />
      </div>
      <div className="-mx-5 grid grid-cols-[minmax(0,1fr)] min-[900px]:mx-0 min-[900px]:mt-3 min-[900px]:grid-cols-2 min-[900px]:items-start min-[900px]:gap-11">
        <div className="relative min-[900px]:sticky min-[900px]:top-24">
          <PhotoCarousel name={product.name} images={product.images} tint={tintClass(product.tint)} />
          <BackButton label="Seguir viendo" fallbackHref="/tienda" iconOnly className="absolute left-4 top-3 min-[900px]:hidden" />
          <div className="absolute right-4 top-3 flex gap-2">
            {/* Sin barra de arriba en el celular, el carrito sigue a la mano. */}
            {cartCount > 0 && (
              <Link
                href={CART_HREF}
                aria-label={`Carrito: ${piecesLabel(cartCount)}`}
                className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-pdp-surface md:hidden"
              >
                <ShoppingBag className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
                <span className="absolute -right-1 -top-1 h-[22px] min-w-[22px] rounded-full bg-pdp-error px-1.5 text-center text-sm font-bold leading-[22px] text-pdp-surface">
                  {cartCount}
                </span>
              </Link>
            )}
            <FavoriteButton productId={product.id} productName={product.name} onToggled={setFavMessage} onPhoto />
          </div>
          <p className="sr-only" role="status">
            {favMessage}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-5 px-4 pb-6 pt-6 min-[900px]:px-0 min-[900px]:pb-0 min-[900px]:pt-1">
          <div className="flex flex-col gap-1.5">
            {product.tagline ? (
              <>
                <p className="text-balance break-words text-[38px] font-bold leading-[1.02] tracking-[-0.8px] min-[900px]:text-[52px]">
                  {product.tagline}
                </p>
                <h1 className="break-words text-[19px] font-medium leading-6">{product.name}</h1>
              </>
            ) : (
              <h1 className="text-balance break-words text-[32px] font-bold leading-[1.05] tracking-[-0.6px] min-[900px]:text-[44px]">
                {product.name}
              </h1>
            )}
            {product.variants.length === 1 && hasVariantName(variant.name) && (
              <p className="text-[17px] text-pdp-text-2">{variant.name}</p>
            )}
            {(variant.listPrice !== undefined || soldOut) && (
              <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums" data-testid="ficha-precio">
                {variant.listPrice !== undefined && (
                  <s className="text-lg text-pdp-text-2">
                    <span className="sr-only">Antes </span>
                    {formatStorePrice(variant.listPrice)}
                  </s>
                )}
                <b className="text-[24px] leading-8">
                  {variant.listPrice !== undefined && <span className="sr-only">Ahora </span>}
                  {formatStorePrice(variant.price)}
                </b>
              </p>
            )}
          </div>

          {product.flash && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-pdp-honey px-3.5 py-2.5 text-[17px] text-pdp-ink" data-testid="ficha-oferta">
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

          {points.length > 0 && (
            <ul
              aria-label="Lo más importante"
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            >
              {points.map((point) => (
                <li
                  key={point}
                  className="flex min-h-16 items-center justify-center rounded-[18px] bg-pdp-surface px-2 py-2 text-center text-base font-semibold leading-[19px]"
                >
                  <span className="min-w-0 hyphens-auto break-words">{point}</span>
                </li>
              ))}
            </ul>
          )}

          {product.kitPieces && product.kitPieces.length > 0 && (
            <div className="rounded-[18px] bg-pdp-surface p-4 text-[17px]">
              <h2 className="font-bold">Este kit trae</h2>
              <ul className="mt-1 list-disc pl-5">
                {product.kitPieces.map((p) => (
                  <li key={p.label}>{p.quantity > 1 ? `${p.quantity} × ${p.label}` : p.label}</li>
                ))}
              </ul>
            </div>
          )}

          {product.variants.length > 1 && (
            <div className="flex flex-col gap-2">
              {product.variantProperties && product.variantProperties.length > 0 && (
                <p className="text-[17px] font-semibold">{product.variantProperties.join(" · ")}</p>
              )}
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
                      onClick={() => setVariantId(v.id)}
                      className={cn(
                        "inline-flex min-h-12 items-center rounded-2xl border-2 px-4 text-[17px] font-semibold",
                        active ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
                      )}
                    >
                      {v.available > 0 ? v.name : `${v.name} · agotado`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {soldOut ? (
            <StockAlertForm
              variantId={variant.id}
              label={product.variants.length > 1 ? `${product.name} (${variant.name})` : product.name}
              customer={customer}
            />
          ) : (
            // Fijo abajo en el celular.
            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-pdp-border bg-pdp-bg px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 min-[900px]:static min-[900px]:border-0 min-[900px]:p-0">
              {full ? (
                <Link href={CART_HREF} onClick={openCart} className={buyButton}>
                  {variant.available === 1 ? "Ya está en tu carrito" : "Ya tienes todas en tu carrito"}
                </Link>
              ) : (
                <button
                  type="button"
                  className={buyButton}
                  onClick={(e) => {
                    addOne(variant);
                    openCartPanel({ name: product.name, imageUrl: product.imageUrl }, e.currentTarget);
                  }}
                >
                  Lo quiero · {formatStorePrice(variant.price)}
                </button>
              )}
            </div>
          )}

          {complement && (
            <PairOffer
              product={product}
              variant={variant}
              other={complement}
              delivery={cartDelivery}
              onAdd={(other, trigger) => {
                addOne(variant);
                addOne(other);
                openCartPanel({ name: `${product.name} y ${complement.name}`, imageUrl: product.imageUrl }, trigger);
              }}
            />
          )}

          <div className="border-b border-pdp-border">
            {hasSheet && (
              <Fold title={fits ? "¿Le queda?" : "Más detalles"}>
                <ProductSheet product={product} variant={variant} sizeGuide={sizeGuide} morePoints={morePoints} />
                {product.description && (
                  <div id="descripcion-producto" className="flex flex-col gap-2">
                    {descriptionBlocks(product.description).map((b, i) => (
                      <p key={i} className="break-words">
                        {b.heading && <strong className="font-semibold">{b.heading}: </strong>}
                        {b.body}
                      </p>
                    ))}
                  </div>
                )}
              </Fold>
            )}
            <Fold title="Entrega y pago">
              <DeliveryInfo delivery={delivery} />
            </Fold>
            <Fold title="Cambios" testId="ficha-confianza">
              <p>{help.returns}</p>
              <Link href="/terminos" className="inline-flex min-h-11 items-center self-start underline underline-offset-4">
                Ver términos y cambios
              </Link>
            </Fold>
          </div>
          {help.whatsappHref && (
            <a
              href={help.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 self-start text-lg font-semibold underline underline-offset-4"
            >
              <MessageCircle className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
              Pregunta por este producto
            </a>
          )}
          {/* En el celular, las categorías van al final: arriba manda la foto. */}
          <StoreCrumbs className="min-[900px]:hidden" items={crumbs} />
        </div>
      </div>
      <ProductViewTracker productId={product.id} />
    </div>
  );
}

const KEY_POINTS_SHOWN = 3;

// Sección plegada (<details>: abre sin JavaScript y con el teclado).
function Fold({ title, testId, children }: { title: string; testId?: string; children: React.ReactNode }) {
  return (
    <details className="group/fold border-t border-pdp-border" data-testid={testId}>
      <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-3 px-0.5 [&::-webkit-details-marker]:hidden">
        <h2 className="text-[19px] font-semibold">{title}</h2>
        <ChevronDown
          className="h-6 w-6 flex-shrink-0 transition-transform group-open/fold:rotate-180 motion-reduce:transition-none"
          strokeWidth={2}
          aria-hidden="true"
        />
      </summary>
      <div className="flex flex-col gap-3 px-0.5 pb-5 text-[17px] leading-6">{children}</div>
    </details>
  );
}

function DeliveryInfo({ delivery }: { delivery: StoreProductDelivery }) {
  return (
    <>
      {delivery.pickupEnabled && (
        <div className="flex gap-2.5">
          <Store className="mt-0.5 h-5 w-5 flex-shrink-0 text-pdp-caramel-deep" strokeWidth={2} aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">Recoge en tienda</p>
            {delivery.storeAddress && <p>{delivery.storeAddress}</p>}
          </div>
        </div>
      )}
      {delivery.deliveryEnabled && (
        <div className="flex gap-2.5">
          <Truck className="mt-0.5 h-5 w-5 flex-shrink-0 text-pdp-caramel-deep" strokeWidth={2} aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">A domicilio</p>
            <p>{delivery.deliveryArea ? `Te lo llevamos en ${delivery.deliveryArea}` : "Te lo llevamos"}</p>
            <p className="tabular-nums">
              {delivery.deliveryFee > 0 || delivery.deliveryFeeVaries ? (
                <>
                  Envío {delivery.deliveryFeeVaries ? "desde " : ""}
                  {formatStorePrice(delivery.deliveryFee)}
                  {delivery.freeDeliveryFrom !== null &&
                    ` · Gratis desde ${formatStorePrice(delivery.freeDeliveryFrom)}${delivery.freeDeliveryVaries ? " según tu zona" : ""}`}
                </>
              ) : (
                "Envío gratis"
              )}
            </p>
          </div>
        </div>
      )}
      <div className="flex gap-2.5">
        <Banknote className="mt-0.5 h-5 w-5 flex-shrink-0 text-pdp-caramel-deep" strokeWidth={2} aria-hidden="true" />
        <p>Pagas {delivery.payMoment}</p>
      </div>
    </>
  );
}

// Fotos del producto: carrusel con scroll-snap (deslizar en el celular o con
// el trackpad), puntos y flechas para ir a una foto. Sobre el color del
// producto, con una huella atrás.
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
    <div className={cn("relative h-[380px] overflow-hidden rounded-b-[36px] min-[900px]:aspect-[14/15] min-[900px]:h-auto min-[900px]:max-h-[calc(100vh-8rem)] min-[900px]:w-full min-[900px]:rounded-[32px]", tint)}>
      <PawPrint
        className="pointer-events-none absolute left-1/2 top-1/2 h-[86%] w-[86%] -translate-x-1/2 -translate-y-1/2 fill-pdp-surface text-pdp-surface opacity-30"
        strokeWidth={1}
        aria-hidden="true"
      />
      {images.length > 0 && (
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
            <div key={url} className={cn("h-full w-full flex-shrink-0 snap-center p-5 pt-14 min-[900px]:p-10", many && "pb-12")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={many ? `${name}, foto ${i + 1} de ${images.length}` : name}
                width={600}
                height={600}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                draggable={false}
                className="h-full w-full object-contain mix-blend-multiply"
              />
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
