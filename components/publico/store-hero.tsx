import { Bone, Cat, Dog, PawPrint } from "lucide-react";

// Banner de la portada de la tienda: título y una ilustración hecha con
// íconos (perro, gato, hueso y huellas) en los colores de la marca.
export function StoreHero() {
  return (
    <section
      aria-labelledby="tienda-titulo"
      className="pdp-dark relative mb-5 mt-5 overflow-hidden rounded-pdp-card bg-pdp-ink px-5 py-7 text-pdp-surface md:px-10 md:py-12"
    >
      <div className="relative z-10 max-w-[58%] md:max-w-[460px]">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-pdp-honey">
          <span className="hidden md:inline">Pet Shop · </span>Tienda en línea
        </p>
        <h1 id="tienda-titulo" className="mt-2 text-[28px] font-semibold leading-[1.08] tracking-[-0.5px] md:text-[44px]">
          Todo para consentir a tu peludo
        </h1>
        <p className="mt-2 text-sm md:text-base">Juguetes, accesorios y ropa para tu mejor amigo.</p>
      </div>

      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-[46%] md:w-[48%]">
        {/* Huellas que cruzan el banner. */}
        {[
          "left-[4%] bottom-[10%] -rotate-12",
          "left-[18%] bottom-[30%] rotate-6",
          "left-[8%] top-[18%] -rotate-[20deg] hidden md:block",
        ].map((pos) => (
          <PawPrint key={pos} className={`absolute h-6 w-6 text-pdp-honey opacity-40 ${pos}`} strokeWidth={2} />
        ))}
        <span className="absolute right-[-12%] top-1/2 inline-flex h-40 w-40 -translate-y-1/2 items-center justify-center rounded-full bg-pdp-honey md:right-[6%] md:h-56 md:w-56">
          <Dog className="h-20 w-20 text-pdp-ink md:h-28 md:w-28" strokeWidth={1.75} />
        </span>
        <span className="absolute right-[44%] top-[10%] inline-flex h-14 w-14 items-center justify-center rounded-full bg-pdp-tint-3 md:right-[46%] md:h-20 md:w-20">
          <Cat className="h-7 w-7 text-pdp-ink md:h-10 md:w-10" strokeWidth={2} />
        </span>
        <span className="absolute bottom-[8%] right-[40%] inline-flex h-11 w-11 items-center justify-center rounded-full bg-pdp-tint-1 md:bottom-[12%] md:right-[44%] md:h-16 md:w-16">
          <Bone className="h-5 w-5 -rotate-45 text-pdp-ink md:h-8 md:w-8" strokeWidth={2} />
        </span>
      </div>
    </section>
  );
}
