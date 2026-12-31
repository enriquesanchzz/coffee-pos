import { PawPrint } from "lucide-react";

export type StoreHeroPromo = {
  // "Colección Navidad" (o el título configurado).
  title: string;
  text: string | null;
  cta: string;
  onClick: () => void;
};

// Banda verde de la portada: la colección destacada vigente (va debajo de lo
// demás) o, sin productos todavía, el saludo de la tienda.
export function StoreHero({ promo = null }: { promo?: StoreHeroPromo | null }) {
  const Heading = promo ? "h2" : "h1";
  return (
    <section
      aria-labelledby="banda-titulo"
      className="pdp-dark relative overflow-hidden rounded-[28px] bg-pdp-ink px-6 py-6 text-pdp-surface md:px-10 md:py-10"
    >
      <div className="relative z-10 max-w-[70%] md:max-w-[560px]">
        <Heading id="banda-titulo" className="text-[30px] font-bold leading-8 tracking-[-0.5px] md:text-[44px] md:leading-[46px]">
          {promo ? promo.title : "Todo para consentir a tu peludo"}
        </Heading>
        {promo && (
          <>
            {promo.text && <p className="mt-1 line-clamp-2 text-lg leading-6">{promo.text}</p>}
            <button
              type="button"
              onClick={promo.onClick}
              className="mt-1 inline-flex min-h-11 items-center text-left text-[17px] font-semibold text-pdp-honey underline underline-offset-4"
            >
              {promo.cta} →
            </button>
          </>
        )}
      </div>
      <PawPrint
        aria-hidden="true"
        className="pointer-events-none absolute -right-6 top-1/2 h-36 w-36 -translate-y-1/2 -rotate-12 fill-pdp-honey text-pdp-honey md:right-8 md:h-52 md:w-52"
        strokeWidth={1}
      />
    </section>
  );
}
