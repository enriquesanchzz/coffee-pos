import type { Metadata, Viewport } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { PawPrint, ShoppingBag, Store, Ticket } from "lucide-react";
import { getPublicLoyaltyCard } from "@/lib/loyalty";
import { getLoyaltyInfo } from "@/lib/loyalty-info";
import { orNotFound } from "@/lib/not-found";
import { getBusinessSettings } from "@/lib/settings";
import { getThemeSettings } from "@/lib/theme";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { formatDate } from "@/lib/time";
import { StoreShell } from "@/components/publico/store-shell";
import { BackButton } from "@/components/publico/back-button";
import { InstallCardHint } from "@/components/publico/install-card-hint";
import { LoyaltyHowItWorks } from "@/components/publico/loyalty-how-it-works";

// Manifiesto + ícono para "Agregar a pantalla de inicio" (lib/card-app.ts).
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const [{ code }, { publicSiteName }] = await Promise.all([params, getBusinessSettings()]);
  return {
    title: { absolute: `Tarjeta de lealtad · ${publicSiteName}` },
    manifest: `/lealtad/${encodeURIComponent(code)}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: publicSiteName, statusBarStyle: "default" },
    icons: { apple: "/lealtad/icono/180" },
    robots: { index: false, follow: false },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { color } = await getThemeSettings();
  return { themeColor: color };
}

const button = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold";
const primaryButton = `${button} bg-pdp-ink text-pdp-surface`;
const secondaryButton = `${button} border-2 border-pdp-ink bg-pdp-surface text-pdp-ink hover:bg-pdp-bg`;

// Página pública (sin sesión) de la tarjeta de lealtad de un cliente, con
// el diseño de la tienda: tarjeta verde con el QR (el mismo con el que caja
// busca al cliente), puntos y nivel, cupones, accesos a la tienda y "Cómo
// funciona". No es un pase de Apple/Google Wallet (ver docs/CONTINUE.md):
// es una página para el celular que se puede poner en la pantalla de inicio.
export default async function TarjetaLealtadPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  // ?nuevo=1: recién registrado en línea (components/publico/signup-form.tsx).
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { code } = await params;
  const justRegistered = (await searchParams).nuevo === "1";
  // Tarjeta inexistente -> 404 real (ver not-found.tsx de esta ruta).
  const settings = await getBusinessSettings();
  // Solo los negocios que ve el cliente (Configuración → Sitio web).
  const card = await orNotFound(getPublicLoyaltyCard(code, settings.publicBusinessUnits));
  const [qrSvg, info, account] = await Promise.all([
    QRCode.toString(card.code, { type: "svg", width: 200, margin: 1 }),
    getLoyaltyInfo(settings),
    // Sin contraseña todavía: se le ofrece crearla desde aquí (lib/customer-account.ts).
    prisma.loyaltyCard.findUnique({
      where: { code: card.code },
      select: { customer: { select: { passwordHash: true, phone: true } } },
    }),
  ]);
  const firstName = card.customerName.trim().split(" ")[0];
  const canCreateAccount = !!account?.customer.phone && !account.customer.passwordHash;

  return (
    <StoreShell settings={settings} wide={false}>
      <div className="flex flex-col gap-4 pt-5">
        <BackButton label="Volver" fallbackHref={settings.storeOpen || settings.storeComingSoon ? "/tienda" : "/registro"} />
        {justRegistered && (
          <div role="status" className="rounded-pdp-panel bg-pdp-honey p-4 text-sm">
            <p className="text-base font-semibold">¡Listo, ya tienes tu tarjeta!</p>
            <p>Pide en línea con tu teléfono y tus puntos se suman solos.</p>
          </div>
        )}

        {/* La tarjeta: verde bosque con el QR sobre blanco. */}
        <section
          aria-labelledby="tarjeta-titulo"
          className="pdp-dark relative overflow-hidden rounded-pdp-card bg-pdp-ink p-5 text-pdp-surface"
        >
          <PawPrint className="absolute -right-4 -top-4 h-28 w-28 text-pdp-honey opacity-20" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-pdp-honey">Tarjeta de lealtad</p>
          <h1 id="tarjeta-titulo" className="mt-1 text-[28px] font-semibold leading-tight">
            Hola, {firstName}
          </h1>
          <div className="mt-4 flex justify-center">
            <div
              role="img"
              aria-label="Código QR de tu tarjeta"
              className="rounded-[20px] bg-pdp-surface p-3"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          </div>
          <p className="mt-3 text-center text-sm">Juntas puntos en cada compra.</p>
        </section>

        {/* Saldo para usar como descuento (aparte del progreso de nivel). */}
        {card.wallet.length > 0 && (
          <section aria-label="Saldo para usar" data-testid="saldo-tarjeta" className="flex flex-col gap-2 rounded-pdp-panel bg-pdp-surface p-4">
            <p className="text-sm font-semibold">Saldo para usar en tus compras</p>
            {card.wallet.map((w) => (
              <div key={w.unit} className="flex flex-col gap-0.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm">{card.wallet.length > 1 ? w.label : `${w.points} pts`}</p>
                  <p className="text-2xl font-bold tabular-nums">
                    {formatCurrency(w.value)}
                    {card.wallet.length > 1 && <span className="ml-1 text-sm font-medium text-pdp-text-2">{w.points} pts</span>}
                  </p>
                </div>
                {w.expiresNext && (
                  <p className="text-xs text-pdp-text-2" data-testid="puntos-vencen">
                    {w.expiresNext.points} pts vencen el {formatDate(w.expiresNext.date)}
                  </p>
                )}
              </div>
            ))}
            <p className="text-xs text-pdp-text-2">
              Úsalo al pagar en caja o en la tienda en línea, hasta el tope de cada compra.{" "}
              <Link href="/terminos#lealtad" className="underline underline-offset-2">
                Ver condiciones
              </Link>
            </p>
          </section>
        )}

        {/* Puntos y nivel por programa. */}
        <section aria-label="Tus puntos" className="flex flex-col gap-4 rounded-pdp-panel bg-pdp-surface p-4">
          {card.programs.map((p) => (
            <div key={p.program} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold">{card.programs.length > 1 ? p.label : "Tus puntos"}</p>
                <p className="text-2xl font-bold tabular-nums">
                  {p.points} <span className="text-sm font-medium text-pdp-text-2">pts</span>
                </p>
              </div>
              {p.nextTier ? (
                <>
                  <div className="h-2.5 overflow-hidden rounded-full bg-pdp-bg" aria-hidden>
                    <div
                      className="h-full rounded-full bg-pdp-honey"
                      style={{ width: `${Math.min(100, (p.points / p.nextTier.pointsRequired) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-pdp-text-2">
                    {p.tier ? `Nivel ${p.tier.name} · ` : ""}te faltan {p.nextTier.missing} pts para {p.nextTier.name}
                  </p>
                </>
              ) : (
                p.tier && <p className="text-xs text-pdp-text-2">Nivel {p.tier.name}: ¡el más alto!</p>
              )}
              {p.tier?.benefits && <p className="text-xs text-pdp-text-2">{p.tier.benefits}</p>}
            </div>
          ))}
        </section>

        {card.coupons.length > 0 && (
          <section aria-labelledby="cupones-titulo" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-tint-2 p-4">
            <h2 id="cupones-titulo" className="flex items-center gap-2 text-base font-semibold">
              <Ticket className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
              Tus cupones
            </h2>
            <ul className="flex flex-col gap-2">
              {card.coupons.map((c) => (
                <li key={c.code} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] bg-pdp-surface px-3 py-2 text-sm">
                  <span>{c.label}</span>
                  <span className="font-mono font-semibold">{c.code}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs">Úsalos al pagar.</p>
          </section>
        )}

        {card.pendingWelcomeLabel !== null && (
          <div className="flex flex-col gap-1 rounded-pdp-panel border-2 border-dashed border-pdp-caramel bg-pdp-surface p-4 text-center">
            <p className="text-sm font-semibold">Cupón de bienvenida: {card.pendingWelcomeLabel}</p>
            <p className="text-xs text-pdp-text-2">Se activa cuando confirmemos tu teléfono en la tienda.</p>
          </div>
        )}

        {/* Regresar a la tienda o al carrito. */}
        {settings.storeOpen && (
          <div className="grid grid-cols-2 gap-3">
            <Link href="/tienda" className={primaryButton}>
              <Store className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Ir a la tienda
            </Link>
            <Link href="/tienda/carrito" className={secondaryButton}>
              <ShoppingBag className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Mi carrito
            </Link>
          </div>
        )}

        <InstallCardHint code={card.code} highlight={justRegistered} />

        {canCreateAccount && (
          <div className="flex flex-col gap-2 rounded-pdp-panel bg-pdp-surface p-4 text-sm">
            <p className="text-base font-semibold">Ve tu tarjeta desde cualquier celular</p>
            <p className="text-pdp-text-2">Crea una contraseña y entra con tu teléfono, aunque cambies de celular.</p>
            <Link href={`/cuenta/contrasena?tarjeta=${encodeURIComponent(card.code)}`} className={secondaryButton}>
              Crear mi contraseña
            </Link>
          </div>
        )}

        <LoyaltyHowItWorks info={info} className="mt-2" />
      </div>
    </StoreShell>
  );
}
