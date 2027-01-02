"use client";

import Link from "next/link";
import { useState } from "react";
import { Banknote, Check, PawPrint, Plus, RefreshCw, Truck } from "lucide-react";
import type { StoreCollection, StoreProduct } from "@/lib/online-store";
import type { StoreBannerView } from "@/lib/store-banners-shared";
import type { StoreFact } from "@/lib/store-text";
import {
  minPrice,
  needTiles,
  quickAddVariant,
  starProducts,
  treatProducts,
  uniquePieces,
} from "@/lib/store-look";
import { quizOptions } from "@/lib/store-quiz";
import { cn, formatStorePrice } from "@/lib/utils";
import { flyToCart } from "./cart-fly";
import { LoyaltyFacts, type LoyaltyStripData } from "./loyalty-strip";
import { ProductCard } from "./product-card";
import { StoreBanners } from "./store-banners";
import { openCartPanel } from "./store-cart-panel";
import { MAX_LINE_QUANTITY, useStoreCart } from "./store-cart";

// Portada de la tienda (rediseño, fase 13), en el orden del diseño. Todo sale
// de los productos, las colecciones y la configuración: lo que no hay, no se
// muestra. Debajo sigue el catálogo completo (store-catalog.tsx).

const WRAP = "mx-auto w-full max-w-[1200px] px-4 md:px-6";
const TITLE = "text-[38px] font-bold leading-10 tracking-[-0.7px] md:text-[52px] md:leading-[55px]";
const TREATS_PHONE = 4;
const TREATS_DESKTOP = 8;
const UNIQUE_SHOWN = 10;

export function StoreHome({
  products,
  collections,
  facts,
  banners,
  bannerSeconds,
  loyalty,
  loyaltyFacts,
  points,
  onAnnounce,
}: {
  products: StoreProduct[];
  collections: StoreCollection[];
  facts: StoreFact[];
  banners: StoreBannerView[];
  bannerSeconds: number;
  loyalty: LoyaltyStripData | null;
  // Reglas y premios vigentes (Clientes → Lealtad).
  loyaltyFacts: string[];
  points: number | null;
  onAnnounce: (message: string) => void;
}) {
  const stars = starProducts(products);
  const needs = needTiles(products, collections);
  const treats = treatProducts(products, TREATS_DESKTOP, new Set(stars.map((p) => p.id)));
  const unique = uniquePieces(products);
  const { hasCats } = quizOptions(products);

  return (
    <>
      {stars.length > 0 ? <Star products={stars} /> : <h1 className="sr-only">Tienda en línea</h1>}
      <div className={cn(WRAP, "pt-6 md:pt-10")}>
        <Facts facts={facts} />
      </div>
      {banners.length > 0 && (
        <div className={cn(WRAP, "pt-7 md:pt-10")}>
          <StoreBanners banners={banners} seconds={bannerSeconds} />
        </div>
      )}
      <div className={cn(WRAP, "flex flex-col gap-9 py-8 md:gap-14 md:py-14")}>
        {needs.length > 0 && (
          <section aria-labelledby="necesita-hoy" className="flex flex-col gap-4">
            <h2 id="necesita-hoy" className={TITLE}>
              ¿Qué necesita hoy?
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {needs.map((n, i) => (
                <li key={n.slug} className="pdp-sube" style={{ animationDelay: `${(i % 6) * 0.05}s` }}>
                  <Link
                    href={`/tienda?${new URLSearchParams({ coleccion: n.slug })}`}
                    className={cn(
                      "pdp-toca relative block h-[164px] overflow-hidden rounded-[26px] p-4 md:h-[210px] md:p-5",
                      NEED_COLORS[i % NEED_COLORS.length]
                    )}
                  >
                    <span className="relative z-10 max-w-[130px] break-words text-[22px] font-bold leading-6 line-clamp-3">{n.name}</span>
                    {n.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={n.imageUrl}
                        alt=""
                        loading="lazy"
                        className={cn(
                          "absolute object-contain",
                          i % NEED_COLORS.length === NEED_COLORS.length - 1
                            ? "bottom-0 right-0 h-[74px] w-[84px] rounded-tl-2xl bg-pdp-surface p-1.5 md:h-[120px] md:w-[140px]"
                            : "bottom-2 right-2 h-[96px] w-[96px] mix-blend-multiply md:h-[140px] md:w-[140px]"
                        )}
                      />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {treats.length > 0 && (
          <section aria-labelledby="para-consentirlo" className="flex flex-col gap-4">
            <h2 id="para-consentirlo" className={TITLE}>
              Para consentirlo hoy
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {treats.map((p, i) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  testId="tarjeta-portada"
                  className={i >= TREATS_PHONE ? "max-md:hidden" : undefined}
                  onAdded={onAnnounce}
                  onFavorite={onAnnounce}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
      {unique.length > 0 && <Unique products={unique} onAnnounce={onAnnounce} />}
      <div className={cn(WRAP, "grid gap-4 py-8 md:grid-cols-2 md:gap-6 md:py-14")}>
        <QuizInvite hasCats={hasCats} />
        <CardInvite loyalty={loyalty} facts={loyaltyFacts} points={points} />
      </div>
    </>
  );
}

// El último va en verde bosque, con la foto sobre blanco.
const NEED_COLORS = [
  "bg-pdp-tint-2",
  "bg-pdp-tint-3",
  "bg-pdp-tint-1",
  "bg-pdp-tint-5",
  "bg-pdp-tint-4",
  "bg-pdp-ink text-pdp-bg",
] as const;

// (1) Producto estrella: hasta 3; cambian solo con los puntos.
function Star({ products }: { products: StoreProduct[] }) {
  const [index, setIndex] = useState(0);
  const add = useStoreCart((s) => s.add);
  const lines = useStoreCart((s) => s.lines);
  const product = products[Math.min(index, products.length - 1)];
  const quick = quickAddVariant(product);
  const href = `/tienda/producto/${product.id}`;
  const price = minPrice(product);
  const list = Math.min(...product.variants.map((v) => v.listPrice ?? v.price));
  const varies = product.variants.some((v) => v.price !== price);
  const priceText = `${varies ? "desde " : ""}${formatStorePrice(price)}`;
  const buy =
    "flex min-h-[66px] w-full items-center justify-center rounded-[20px] bg-pdp-ink px-6 text-[21px] font-bold text-pdp-surface active:scale-[.97] md:w-auto md:px-10";

  const want = (e: React.MouseEvent<HTMLElement>) => {
    if (!quick) return;
    const inCart = lines.find((l) => l.variantId === quick.id)?.quantity ?? 0;
    // Ya lleva todas las piezas: se abre igual, sin agregar de más.
    if (inCart < Math.min(quick.available, MAX_LINE_QUANTITY)) {
      add(quick.id, 1);
      flyToCart(product.imageUrl);
    }
    openCartPanel({ name: product.name, imageUrl: product.imageUrl }, e.currentTarget);
  };

  function buyButton(phone: boolean) {
    const text = quick ? "Lo quiero" : "Ver opciones";
    const label = phone ? `${text} · ${priceText}` : text;
    return quick ? (
      <button type="button" onClick={want} className={buy}>
        {label}
      </button>
    ) : (
      <Link href={href} className={buy}>
        {label}
      </Link>
    );
  }

  function dots() {
    if (products.length < 2) return null;
    return (
      <div role="group" aria-label="Destacados" className="flex">
        {products.map((p, i) => (
          <button
            key={p.id}
            type="button"
            aria-label={p.name}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className="inline-flex h-11 min-w-11 items-center justify-center"
          >
            <span className={cn("block h-3 rounded-full", i === index ? "w-[30px] bg-pdp-ink" : "w-3 bg-pdp-caramel-deep")} />
          </button>
        ))}
      </div>
    );
  }
  return (
    <section aria-label="Producto estrella" data-testid="producto-estrella" className="relative overflow-hidden bg-pdp-honey">
      <PawPrint
        aria-hidden="true"
        strokeWidth={1}
        className="pointer-events-none absolute -right-10 top-2 h-56 w-56 rotate-12 fill-pdp-honey-dark text-pdp-honey-dark md:left-[34%] md:right-auto md:h-96 md:w-96"
      />
      <div className={cn(WRAP, "relative flex flex-col pb-5 pt-1 md:grid md:grid-cols-[1fr_minmax(0,460px)] md:items-center md:gap-8 md:pb-12 md:pt-4")}>
        <div className="flex flex-col md:gap-3">
          <h1
            key={product.id}
            className="pdp-sube pb-2 text-balance break-words text-[54px] font-bold leading-[.98] tracking-[-1.4px] max-md:line-clamp-3 md:text-[92px]"
            style={product.tagline || product.name.length <= 28 ? undefined : { fontSize: "clamp(36px, 6vw, 64px)" }}
          >
            {product.tagline ?? product.name}
          </h1>
          <p className="text-lg font-medium leading-6 md:text-[22px] md:leading-7">
            {product.tagline ? product.name : null}
            {product.tagline ? <span className="max-md:hidden"> · </span> : null}
            <span className={cn(list === price && "max-md:hidden")}>
              {list !== price && (
                <s className="mr-1.5 max-md:ml-2">
                  <span className="sr-only">Antes </span>
                  {formatStorePrice(list)}
                </s>
              )}
              {list !== price && <span className="sr-only">Ahora </span>}
              <b>{priceText}</b>
            </span>
          </p>
          <div className="mt-4 hidden items-center gap-4 md:flex">
            {buyButton(false)}
            {dots()}
          </div>
        </div>
        <Link
          href={href}
          aria-label={`Ver ${product.name}`}
          className="relative mx-auto my-3 flex h-[264px] w-[264px] items-center justify-center rounded-full bg-pdp-bg md:my-0 md:h-[430px] md:w-[430px]"
        >
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={product.id}
              src={product.imageUrl}
              alt=""
              fetchPriority="high"
              className="pdp-estrella h-[92%] w-[92%] object-contain mix-blend-multiply"
            />
          ) : (
            <PawPrint className="h-24 w-24" strokeWidth={1.5} aria-hidden="true" />
          )}
        </Link>
        <div className="flex flex-col items-center gap-1 md:hidden">
          {buyButton(true)}
          {dots()}
        </div>
      </div>
    </section>
  );
}

// (2) Tres datos con ícono, de la configuración.
const FACT_ICONS = { pago: Banknote, entrega: Truck, cambios: RefreshCw } as const;

function Facts({ facts }: { facts: StoreFact[] }) {
  return (
    <ul
      aria-label="Compra tranquilo"
      className="grid gap-2.5"
      style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}
    >
      {facts.map((f) => {
        const Icon = FACT_ICONS[f.kind];
        return (
          <li key={f.kind} className="flex flex-col items-center gap-2 text-center text-base font-semibold leading-5 md:text-lg">
            <Icon className="h-7 w-7 flex-shrink-0 text-pdp-caramel-deep" strokeWidth={2} aria-hidden="true" />
            <span className="min-w-0 break-words">{f.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

// (5) Segunda mano con una sola pieza. Sin contadores ni prisa inventada.
function Unique({ products, onAnnounce }: { products: StoreProduct[]; onAnnounce: (message: string) => void }) {
  return (
    <section aria-labelledby="solo-hay-una" className="pdp-dark bg-pdp-ink py-8 text-pdp-bg md:py-14">
      <div className={cn(WRAP, "flex flex-wrap items-end justify-between gap-x-4")}>
        <div>
          <h2 id="solo-hay-una" className={TITLE}>
            Solo hay una
          </h2>
          <p className="mt-1 text-lg text-pdp-honey">Ropa de segunda mano</p>
        </div>
        <Link
          href="/tienda?condicion=segunda-mano"
          className="inline-flex min-h-11 items-center text-lg font-semibold underline underline-offset-4"
        >
          Ver toda
        </Link>
      </div>
      <ul className="pdp-scroll-x mx-auto mt-4 flex max-w-[1200px] snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:scroll-px-6 md:px-6">
        {products.slice(0, UNIQUE_SHOWN).map((p) => (
          <UniqueCard key={p.id} product={p} onAnnounce={onAnnounce} />
        ))}
      </ul>
    </section>
  );
}

function UniqueCard({ product, onAnnounce }: { product: StoreProduct; onAnnounce: (message: string) => void }) {
  const [variant] = product.variants;
  const inCart = useStoreCart((s) => s.lines.some((l) => l.variantId === variant.id));
  const add = useStoreCart((s) => s.add);
  const round = "inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full";
  return (
    <li
      data-testid="tarjeta-unica"
      className="pdp-light pdp-toca relative w-[172px] flex-shrink-0 snap-start rounded-pdp-card bg-pdp-bg p-2 text-pdp-ink md:w-[214px]"
    >
      <Link href={`/tienda/producto/${product.id}`} aria-label={product.name} className="block rounded-[18px]">
        <span className="flex h-40 items-center justify-center overflow-hidden rounded-[18px] bg-pdp-surface">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
          ) : (
            <PawPrint className="h-10 w-10 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
          )}
        </span>
      </Link>
      <div className="flex min-h-14 items-center justify-between gap-1 pl-1 pt-1.5">
        <p className="min-w-0 leading-5">
          {variant.listPrice !== undefined && variant.listPrice !== variant.price && (
            <s className="block text-sm text-pdp-text-2">
              <span className="sr-only">Antes </span>
              {formatStorePrice(variant.listPrice)}
            </s>
          )}
          <span className="block text-xl font-bold tabular-nums">{formatStorePrice(variant.price)}</span>
          {variant.size && <span className="block truncate text-base">Talla {variant.size}</span>}
        </p>
        {inCart ? (
          <Link href="/tienda/carrito" aria-label={`${product.name}: en tu carrito`} className={cn(round, "bg-pdp-honey")}>
            <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            aria-label={`Agregar al carrito: ${product.name}`}
            onClick={() => {
              add(variant.id, 1);
              flyToCart(product.imageUrl);
              onAnnounce(`${product.name}: agregado a tu carrito.`);
            }}
            className={cn(round, "bg-pdp-ink text-pdp-surface")}
          >
            <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}

const PANEL = "flex flex-col gap-4 rounded-[28px] p-6 md:p-8";
const PANEL_TITLE = "text-[30px] font-bold leading-8 tracking-[-0.5px]";

// (6) Quiz con Perro o Gato ya contestado (gato, solo si hay algo para gato).
function QuizInvite({ hasCats }: { hasCats: boolean }) {
  const button =
    "flex min-h-[58px] flex-1 items-center justify-center whitespace-nowrap rounded-[18px] bg-pdp-ink px-4 text-lg font-bold text-pdp-surface";
  return (
    <section aria-labelledby="no-sabes" data-testid="quiz-link" className={cn(PANEL, "justify-between bg-pdp-honey")}>
      <h2 id="no-sabes" className={PANEL_TITLE}>
        ¿No sabes qué elegir?
      </h2>
      <div className="flex flex-wrap gap-2.5">
        <Link href="/tienda/quiz?mascota=perro" className={button}>
          Tengo perro
        </Link>
        {hasCats && (
          <Link href="/tienda/quiz?mascota=gato" className={button}>
            Tengo gato
          </Link>
        )}
      </div>
    </section>
  );
}

// (7) Tarjeta: con sesión, sus puntos; si no, la invitación con el texto de
// Configuración → Sitio web (vacío = no sale).
function CardInvite({ loyalty, facts, points }: { loyalty: LoyaltyStripData | null; facts: string[]; points: number | null }) {
  const button = "flex min-h-[58px] items-center justify-center rounded-[18px] border-2 border-pdp-ink px-4 text-lg font-bold";
  if (points !== null) {
    return (
      <section aria-labelledby="tu-tarjeta" data-testid="tus-puntos" className={cn(PANEL, "justify-between bg-pdp-tint-3")}>
        <h2 id="tu-tarjeta" className={PANEL_TITLE}>
          {points === 1 ? "Tienes 1 punto" : `Tienes ${points.toLocaleString("es-MX")} puntos`}
        </h2>
        <LoyaltyFacts facts={facts} className="text-lg" />
        <Link href="/cuenta" className={button}>
          Ver mi tarjeta
        </Link>
      </section>
    );
  }
  if (!loyalty) return null;
  return (
    <section aria-labelledby="tu-tarjeta" data-testid="franja-lealtad" className={cn(PANEL, "justify-between bg-pdp-tint-3")}>
      <h2 id="tu-tarjeta" className={PANEL_TITLE}>
        {loyalty.text}
      </h2>
      <LoyaltyFacts facts={facts} className="text-lg" />
      {loyalty.href && (
        <Link href={loyalty.href} className={button}>
          Quiero mi tarjeta gratis
        </Link>
      )}
    </section>
  );
}
