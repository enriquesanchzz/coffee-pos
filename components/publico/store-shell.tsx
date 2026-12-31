import { Suspense } from "react";
import Link from "next/link";
import type { BusinessSettings } from "@/lib/settings-shared";
import { cn } from "@/lib/utils";
import { contactWhatsApp, displayPhone, mapsUrl, openingHours, publicAddress } from "@/lib/store-text";
import { socialLinks } from "@/lib/social-links";
import { fontJost } from "@/lib/fonts";
import { CartFly } from "./cart-fly";
import { CartPanel } from "./store-cart-panel";
import { StoreNav, StoreTabBar } from "./store-nav";
import { StoreVisitTracker } from "./store-analytics";
import { getSignedInCustomer } from "@/lib/customer-account";
import { getStoreCategoryLinks } from "@/lib/online-store";

// Marco de todas las páginas para clientes (tienda, registro, tarjeta,
// cuenta, aviso y términos; rediseño visual de Pata de Perro): barra de
// arriba, pie en verde bosque y, en el celular, la barra de abajo. `compact`
// (página de registro): encabezado miel solo con el nombre y "Ya tengo tarjeta", pie de
// una fila y contenido a todo lo ancho.
export async function StoreShell({
  settings,
  children,
  wide = true,
  mainClassName,
  compact = false,
}: {
  settings: Pick<
    BusinessSettings,
    | "publicSiteName"
    | "publicLogoUrl"
    | "address"
    | "phone"
    | "publicFullAddress"
    | "publicEmail"
    | "publicInstagram"
    | "publicFacebook"
    | "publicTiktok"
    | "publicHours"
    | "publicCity"
    | "publicHoursDays"
    | "publicHoursOpen"
    | "publicHoursClose"
    | "whatsappPhone"
    | "webSignupEnabled"
    | "storeOpen"
    | "storeComingSoon"
    | "publicShowAddress"
    | "storeDeliveryEnabled"
    | "deliveryZones"
  >;
  children: React.ReactNode;
  wide?: boolean;
  mainClassName?: string;
  compact?: boolean;
}) {
  const [customer, categories] = await Promise.all([
    compact ? null : getSignedInCustomer(),
    settings.storeOpen && !compact ? getStoreCategoryLinks() : Promise.resolve([]),
  ]);
  const signedIn = customer !== null;
  // Todo del pie sale de la configuración (Regla 0): domicilio con ciudad,
  // horario armado y cada número con su etiqueta.
  // Negocio solo en línea: sin domicilio en el pie (Configuración → Sitio web).
  const address = settings.publicShowAddress ? publicAddress(settings) : null;
  const hours = settings.publicShowAddress ? openingHours(settings) : null;
  const whatsappSource = settings.whatsappPhone ?? settings.phone;
  const contact = contactWhatsApp(settings);
  const sameNumber =
    !!whatsappSource && !!settings.phone && whatsappSource.replace(/\D/g, "").endsWith(settings.phone.replace(/\D/g, "").slice(-10));
  const social = socialLinks(settings);

  const homeHref = settings.storeOpen || settings.storeComingSoon ? "/tienda" : "/registro";

  if (compact) {
    const row = "inline-flex min-h-11 items-center underline underline-offset-[3px]";
    return (
      <div className={cn("pdp group/shell flex min-h-screen flex-col !bg-pdp-cream text-lg leading-[26px]", fontJost.variable)}>
        <StoreVisitTracker />
        <header className="bg-pdp-honey">
          <div className="mx-auto flex min-h-[60px] w-full max-w-[1160px] items-center justify-between gap-3 px-5 pt-3">
            <Link href={homeHref} className="inline-flex min-h-11 items-center text-xl font-bold">
              {settings.publicSiteName}
            </Link>
            {/* Solo en el primer paso del registro (data-paso, signup-form.tsx). */}
            <Link
              href="/cuenta/entrar"
              className={cn(
                row,
                "flex-shrink-0 px-1 text-[17px] font-semibold group-has-[[data-paso=datos]]/shell:hidden group-has-[[data-paso=final]]/shell:hidden group-has-[[data-paso=mascota]]/shell:hidden"
              )}
            >
              Ya tengo tarjeta
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="pdp-dark bg-pdp-ink text-pdp-cream">
          <div className="mx-auto flex w-full max-w-[1160px] flex-wrap gap-x-7 p-5 text-base">
            {contact && (
              <a href={`https://wa.me/${contact.digits}`} target="_blank" rel="noopener noreferrer" className={cn(row, "text-pdp-honey")}>
                WhatsApp {contact.label}
              </a>
            )}
            {settings.publicEmail && (
              <a href={`mailto:${settings.publicEmail}`} className={cn(row, "text-pdp-honey")}>
                {settings.publicEmail}
              </a>
            )}
            <Link href="/privacidad" className={row}>
              Privacidad
            </Link>
            <Link href="/terminos" className={row}>
              Términos
            </Link>
            <Link href="/tienda/buzon" className={row}>
              Quejas y sugerencias
            </Link>
            {address && (
              <a href={mapsUrl(address)} target="_blank" rel="noopener noreferrer" className={row}>
                {address}
              </a>
            )}
            {hours && <p className="inline-flex min-h-11 items-center">{hours}</p>}
          </div>
        </footer>
      </div>
    );
  }

  const link = "inline-flex min-h-11 items-center underline underline-offset-[3px]";

  return (
    <div className={cn("pdp group/shell flex min-h-screen flex-col", fontJost.variable)}>
      <StoreVisitTracker />
      {/* Miel solo en la portada (data-vista, store-catalog.tsx). En el
          celular, las listas, la búsqueda, el producto y el carrito llevan su
          propio "Volver". */}
      <header className="bg-pdp-bg group-has-[[data-vista=portada]]/shell:bg-pdp-honey max-md:group-has-[[data-testid=pedido-celebracion]]/shell:bg-pdp-honey max-md:group-has-[[data-vista=lista],[data-vista=producto],[data-vista=carrito]]/shell:hidden md:sticky md:top-0 md:z-30">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-4 py-2.5 md:px-6 md:py-3.5">
          <Link
            href={homeHref}
            className="inline-flex min-h-12 min-w-0 flex-shrink-0 items-center text-xl font-bold leading-tight max-md:flex-shrink md:text-2xl"
          >
            <span className="line-clamp-2 break-words">{settings.publicSiteName}</span>
          </Link>
          <StoreNav storeEnabled={settings.storeOpen} signedIn={signedIn} categories={categories} />
        </div>
      </header>

      <main className={cn("mx-auto w-full flex-1 px-5", wide ? "max-w-[1200px]" : "max-w-md", mainClassName)}>{children}</main>

      {/* Al pedir no hay pie: manda el botón. En el producto deja lugar al
          botón fijo del celular. */}
      <footer className="pdp-dark mt-10 bg-pdp-ink text-pdp-bg group-has-[[data-vista=carrito]]/shell:hidden max-[899px]:group-has-[[data-vista=producto]]/shell:pb-24">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap gap-x-7 px-4 py-4 text-base md:px-6">
          {contact && (
            <a href={`https://wa.me/${contact.digits}`} target="_blank" rel="noopener noreferrer" className={link}>
              {sameNumber ? "WhatsApp y teléfono" : "WhatsApp"} {contact.label}
            </a>
          )}
          {settings.phone && !sameNumber && (
            <a href={`tel:${settings.phone.replace(/\D/g, "")}`} className={link}>
              Teléfono {displayPhone(settings.phone)}
            </a>
          )}
          {settings.publicEmail && (
            <a href={`mailto:${settings.publicEmail}`} className={link}>
              {settings.publicEmail}
            </a>
          )}
          {social.length > 0 && (
            <ul aria-label="Redes sociales" className="flex flex-wrap gap-x-7">
              {social.map((s) => (
                <li key={s.href}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={link}>
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <Link href="/terminos" className={link}>
            Términos y cambios
          </Link>
          <Link href="/privacidad" className={link}>
            Privacidad
          </Link>
          <Link href="/tienda/buzon" className={link}>
            Quejas y sugerencias
          </Link>
          {address && (
            <a href={mapsUrl(address)} target="_blank" rel="noopener noreferrer" className={link}>
              {address}
            </a>
          )}
          {hours && <p className="inline-flex min-h-11 items-center">{hours}</p>}
        </div>
      </footer>
      {settings.storeOpen && (
        <Suspense>
          <StoreTabBar signedIn={signedIn} />
          <CartFly />
          <CartPanel
            delivery={{
              enabled: settings.storeDeliveryEnabled,
              zones: settings.deliveryZones.map(({ fee, freeFrom }) => ({ fee, freeFrom })),
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
