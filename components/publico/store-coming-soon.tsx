import Link from "next/link";
import { Construction, PawPrint } from "lucide-react";
import type { BusinessSettings } from "@/lib/settings-shared";
import type { LoyaltyInfo } from "@/lib/loyalty-info";
import { getAppTimeZone } from "@/lib/time";
import { LaunchCountdown } from "./launch-countdown";
import { SignupForm } from "./signup-form";
import { ExistingCardNotice } from "./install-card-hint";
import { LoyaltyHowItWorks } from "./loyalty-how-it-works";

// "domingo 4 de enero" y, si no es a medianoche, "a las 9:00".
export function launchDateLabel(launchAt: number, timeZone = getAppTimeZone()) {
  const parts = new Intl.DateTimeFormat("es-MX", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(launchAt));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = `${get("weekday")} ${get("day")} de ${get("month")}`;
  const hour = Number(get("hour"));
  const minute = get("minute");
  return hour === 0 && minute === "00" ? day : `${day} a las ${hour}:${minute}`;
}

// Cómo se entrega, según lo que esté encendido en Configuración.
function deliveryWords(s: Pick<BusinessSettings, "storePickupEnabled" | "storeDeliveryEnabled">) {
  if (s.storeDeliveryEnabled && s.storePickupEnabled) return ", a domicilio o para recoger";
  if (s.storeDeliveryEnabled) return ", con envío a domicilio";
  return "";
}

// Portada antes de la apertura (lib/store-launch.ts): "En construcción",
// cuenta regresiva y, mientras, el registro a la tarjeta de lealtad con
// cómo funcionan los niveles. No muestra productos ni deja comprar.
export function StoreComingSoon({
  settings,
  info,
}: {
  settings: Pick<
    BusinessSettings,
    "publicSiteName" | "storeLaunchAt" | "webSignupEnabled" | "welcomeCouponPercent" | "storePickupEnabled" | "storeDeliveryEnabled"
  >;
  info: LoyaltyInfo;
}) {
  const launchAt = settings.storeLaunchAt!;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8" data-testid="tienda-proximamente">
      <section
        aria-labelledby="proximamente-titulo"
        className="pdp-dark relative mt-4 overflow-hidden rounded-pdp-card bg-pdp-ink px-5 py-7 text-pdp-surface sm:mt-5 sm:px-8 sm:py-10"
      >
        <PawPrint className="pointer-events-none absolute -bottom-8 -right-8 h-48 w-48 rotate-12 text-pdp-surface opacity-[0.07]" strokeWidth={1.5} aria-hidden="true" />
        <p className="relative flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-pdp-honey">
          <Construction className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          En construcción
        </p>
        <h1 id="proximamente-titulo" className="relative mt-2 text-[28px] font-semibold leading-[1.1] tracking-[-0.5px] sm:text-[40px]">
          Estamos preparando nuestra tienda en línea
        </h1>
        <p className="mt-2 text-sm sm:text-base">
          Abrimos el <span className="font-semibold">{launchDateLabel(launchAt)}</span>. Juguetes, accesorios y ropa para tu mejor
          amigo{deliveryWords(settings)}.
        </p>
        <div className="mt-5">
          <LaunchCountdown launchAt={launchAt} />
        </div>
        {settings.webSignupEnabled && (
          <a
            href="#registro"
            className="mt-6 inline-flex min-h-11 items-center rounded-pdp-btn bg-pdp-honey px-5 text-sm font-semibold text-pdp-ink"
          >
            Mientras, crea tu tarjeta de lealtad
          </a>
        )}
      </section>

      <section id="registro" aria-labelledby="registro-titulo" className="flex scroll-mt-4 flex-col gap-4">
        <div>
          <h2 id="registro-titulo" className="text-2xl font-semibold tracking-[-0.3px]">
            Regístrate antes de que abramos
          </h2>
          <p className="mt-1 text-sm text-pdp-text-2">
            Crea tu tarjeta desde hoy y, en cuanto abramos, úsala en tus compras: acumula puntos, sube de nivel y recibe cupones, también
            en el cumpleaños de tus mascotas.
          </p>
        </div>
        <ExistingCardNotice />
        {settings.webSignupEnabled ? (
          <div className="max-w-md">
            <SignupForm welcomePercent={settings.welcomeCouponPercent} />
          </div>
        ) : (
          <p className="text-sm text-pdp-text-2">Por ahora el registro es en tienda: pídele tu tarjeta a quien te atienda.</p>
        )}
        <p className="text-sm">
          ¿Ya tienes cuenta?{" "}
          <Link href="/cuenta/entrar" className="font-semibold underline underline-offset-2">
            Entra para ver tu tarjeta
          </Link>
        </p>
      </section>

      <LoyaltyHowItWorks info={info} />
    </div>
  );
}
