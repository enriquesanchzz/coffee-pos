import { Bone, Cat, Dog, PawPrint, Sparkles } from "lucide-react";
import { normalizeText } from "@/lib/store-taxonomy";

// ¿Hay algo para gato en la tienda? Solo entonces el banner lleva el gato.
export function hasCatCategory(categories: readonly string[]): boolean {
  return categories.some((c) => /\b(gat[oa]s?|gatit[oa]s?|felin[oa]s?)\b/.test(normalizeText(c)));
}

export type StoreHeroPromo = {
  // "Colección Navidad" (o el título configurado).
  title: string;
  text: string | null;
  cta: string;
  onClick: () => void;
};

// Banner de la portada de la tienda: título y una ilustración hecha con
// íconos (perro, hueso, huellas y, si hay categorías para gato, un gato) en
// los colores de la marca. Con una colección destacada vigente, el banner la
// promociona. En el celular (< 640 px) es compacto para que la primera fila
// de productos asome sin hacer scroll.
// Con una categoría elegida, el título es el suyo (también para Google).
export type StoreHeroHeading = { title: string; parent: string | null };

export function StoreHero({
  promo = null,
  heading = null,
  cats = false,
}: {
  promo?: StoreHeroPromo | null;
  heading?: StoreHeroHeading | null;
  cats?: boolean;
}) {
  return (
    <section
      aria-labelledby="tienda-titulo"
      className="pdp-dark relative mb-4 mt-4 overflow-hidden rounded-pdp-card bg-pdp-ink px-5 py-4 text-pdp-surface sm:mb-5 sm:mt-5 sm:py-7 md:px-10 md:py-12"
    >
      <div className="relative z-10 max-w-[66%] sm:max-w-[58%] md:max-w-[460px]">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-pdp-honey sm:text-xs">
          {promo ? (
            <>
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Colección destacada
            </>
          ) : heading ? (
            <span>{heading.parent ?? "Tienda en línea"}</span>
          ) : (
            <span>
              <span className="hidden md:inline">Pet Shop · </span>Tienda en línea
            </span>
          )}
        </p>
        <h1
          id="tienda-titulo"
          className="mt-1 text-[22px] font-semibold leading-[1.1] tracking-[-0.3px] sm:mt-2 sm:text-[28px] sm:tracking-[-0.5px] md:text-[44px]"
        >
          {promo ? promo.title : (heading?.title ?? "Todo para consentir a tu peludo")}
        </h1>
        {promo ? (
          <>
            {promo.text && <p className="mt-1 line-clamp-2 text-sm sm:mt-2 md:text-base">{promo.text}</p>}
            <button
              type="button"
              onClick={promo.onClick}
              className="-ml-1 mt-1 inline-flex min-h-11 items-center px-1 text-sm font-semibold text-pdp-honey underline-offset-4 hover:underline sm:mt-2 md:text-base"
            >
              {promo.cta} →
            </button>
          </>
        ) : heading ? null : (
          <p className="mt-2 hidden text-sm sm:block md:text-base">Juguetes, accesorios y ropa para tu mejor amigo.</p>
        )}
      </div>

      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-[40%] sm:w-[46%] md:w-[48%]">
        {/* Huellas que cruzan el banner. */}
        {[
          "left-[4%] bottom-[10%] -rotate-12 hidden sm:block",
          "left-[18%] bottom-[30%] rotate-6",
          "left-[8%] top-[18%] -rotate-[20deg] hidden md:block",
        ].map((pos) => (
          <PawPrint key={pos} className={`absolute h-5 w-5 text-pdp-honey opacity-40 sm:h-6 sm:w-6 ${pos}`} strokeWidth={2} />
        ))}
        <span className="absolute right-[-14%] top-1/2 inline-flex h-28 w-28 -translate-y-1/2 items-center justify-center rounded-full bg-pdp-honey sm:right-[-12%] sm:h-40 sm:w-40 md:right-[6%] md:h-56 md:w-56">
          <Dog className="h-14 w-14 text-pdp-ink sm:h-20 sm:w-20 md:h-28 md:w-28" strokeWidth={1.75} />
        </span>
        {cats && (
          <span className="absolute right-[44%] top-[10%] hidden h-14 w-14 items-center justify-center rounded-full bg-pdp-tint-3 sm:inline-flex md:right-[46%] md:h-20 md:w-20">
            <Cat className="h-7 w-7 text-pdp-ink md:h-10 md:w-10" strokeWidth={2} />
          </span>
        )}
        <span className="absolute bottom-[8%] right-[44%] hidden h-11 w-11 items-center justify-center rounded-full bg-pdp-tint-1 sm:inline-flex md:bottom-[12%] md:right-[44%] md:h-16 md:w-16">
          <Bone className="h-5 w-5 -rotate-45 text-pdp-ink md:h-8 md:w-8" strokeWidth={2} />
        </span>
      </div>
    </section>
  );
}
