import Link from "next/link";
import type { BusinessSettings } from "@/lib/settings-shared";
import { cn, toWhatsAppNumber } from "@/lib/utils";
import { displayPhone, mapsUrl, openingHours, publicAddress } from "@/lib/store-text";
import { socialLinks } from "@/lib/social-links";
import { fontJost } from "@/lib/fonts";
import { StoreNav } from "./store-nav";
import { StoreVisitTracker } from "./store-analytics";
import { getSignedInCustomer } from "@/lib/customer-account";
import { getStoreCategoryNames } from "@/lib/online-store";

// Marco de todas las páginas para clientes (tienda, registro, tarjeta,
// cuenta, aviso y términos; rediseño visual de Pata de Perro): encabezado y
// pie en verde bosque con logo, "Mi tarjeta" y carrito.
export async function StoreShell({
  settings,
  children,
  wide = true,
  mainClassName,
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
  >;
  children: React.ReactNode;
  wide?: boolean;
  mainClassName?: string;
}) {
  const [customer, categories] = await Promise.all([
    getSignedInCustomer(),
    settings.storeOpen ? getStoreCategoryNames() : Promise.resolve([]),
  ]);
  const signedIn = customer !== null;
  // Todo del pie sale de la configuración (Regla 0): domicilio con ciudad,
  // horario armado y cada número con su etiqueta.
  // Negocio solo en línea: sin domicilio en el pie (Configuración → Sitio web).
  const address = settings.publicShowAddress ? publicAddress(settings) : null;
  const hours = openingHours(settings);
  const whatsappSource = settings.whatsappPhone ?? settings.phone;
  const whatsapp = whatsappSource ? toWhatsAppNumber(whatsappSource) : null;
  const sameNumber =
    !!whatsappSource && !!settings.phone && whatsappSource.replace(/\D/g, "").endsWith(settings.phone.replace(/\D/g, "").slice(-10));
  const social = socialLinks(settings);
  const footerLink = "inline-flex min-h-11 items-center text-pdp-honey underline underline-offset-2";

  return (
    <div className={cn("pdp flex min-h-screen flex-col", fontJost.variable)}>
      <StoreVisitTracker />
      {/* Verde bosque como el pie: le da contraste a la página clara. */}
      <header className="pdp-dark bg-pdp-ink text-pdp-surface">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-5 py-3">
          <Link
            href={settings.storeOpen || settings.storeComingSoon ? "/tienda" : "/registro"}
            className="inline-flex min-h-11 min-w-0 items-center gap-2.5"
          >
            {settings.publicLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.publicLogoUrl}
                alt={`Logo de ${settings.publicSiteName}`}
                width={44}
                height={44}
                className="h-11 w-11 flex-shrink-0 rounded-xl bg-pdp-bg object-contain"
              />
            ) : null}
            {/* En celular, junto al logo, "Mi tarjeta" y el carrito, el nombre se
                cortaba a "Pata de Pe…": baja a dos líneas en vez de cortarse. */}
            <span className="line-clamp-2 break-words text-[17px] font-bold leading-tight text-pdp-surface sm:text-[19px]">
              {settings.publicSiteName}
            </span>
          </Link>
          <StoreNav
            storeEnabled={settings.storeOpen}
            signedIn={signedIn}
            signupEnabled={settings.webSignupEnabled}
            categories={categories}
            whatsapp={whatsapp}
          />
        </div>
      </header>

      <main className={cn("mx-auto w-full flex-1 px-5", wide ? "max-w-[1200px]" : "max-w-md", mainClassName)}>{children}</main>

      <footer className="pdp-dark mt-10 bg-pdp-ink px-5 py-8 text-pdp-bg">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-1 text-center text-sm">
          <p className="text-base font-semibold">{settings.publicSiteName}</p>
          {address && (
            <a href={mapsUrl(address)} target="_blank" rel="noopener noreferrer" className={footerLink}>
              {address}
            </a>
          )}
          {hours && <p>{hours}</p>}
          <p className="flex flex-wrap items-center justify-center gap-x-4">
            {whatsapp && whatsappSource && (
              <span>
                {sameNumber ? "WhatsApp y teléfono" : "WhatsApp"}:{" "}
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={footerLink}>
                  {displayPhone(whatsappSource)}
                </a>
              </span>
            )}
            {settings.phone && !sameNumber && (
              <span>
                Teléfono:{" "}
                <a href={`tel:${settings.phone.replace(/\D/g, "")}`} className={footerLink}>
                  {displayPhone(settings.phone)}
                </a>
              </span>
            )}
            {settings.publicEmail && (
              <a href={`mailto:${settings.publicEmail}`} className={footerLink}>
                {settings.publicEmail}
              </a>
            )}
          </p>
          {social.length > 0 && (
            <ul aria-label="Redes sociales" className="flex flex-wrap justify-center gap-x-4">
              {social.map((s) => (
                <li key={s.href}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={footerLink}>
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="flex flex-wrap justify-center gap-x-4">
            <Link href="/privacidad" className={footerLink}>
              Aviso de privacidad
            </Link>
            <Link href="/terminos" className={footerLink}>
              Términos y cambios
            </Link>
            <Link href="/tienda/buzon" className={footerLink}>
              Quejas y sugerencias
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
