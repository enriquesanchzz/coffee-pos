import type { Metadata, Viewport } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { getPublicLoyaltyCard } from "@/lib/loyalty";
import { getLoyaltyInfo } from "@/lib/loyalty-info";
import { orNotFound } from "@/lib/not-found";
import { getBusinessSettings } from "@/lib/settings";
import { getThemeSettings } from "@/lib/theme";
import { prisma } from "@/lib/prisma";
import { pesos } from "@/lib/loyalty-tier-reward";
import type { LoyaltyProgramSummary } from "@/lib/loyalty-points";
import type { LoyaltyInfo } from "@/lib/loyalty-info";
import type { CouponCard } from "@/lib/coupon-label";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/time";
import { StoreShell } from "@/components/publico/store-shell";
import { PageTitle, storeHomeHref } from "@/components/publico/page-title";
import { rewardAmount } from "@/components/publico/loyalty-rewards";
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

const PANEL = "rounded-[26px] bg-pdp-surface p-5";
const outlineButton =
  "inline-flex min-h-[52px] items-center justify-center rounded-2xl border-2 border-pdp-ink px-4 text-[17px] font-semibold hover:bg-pdp-tint-1";

const puntos = (n: number) => `${n.toLocaleString("es-MX")} ${n === 1 ? "punto" : "puntos"}`;

// Página pública (sin sesión) de la tarjeta de lealtad de un cliente: saldo
// y QR (el mismo con el que caja lo busca), lo que falta para el siguiente
// premio, cupones y premios. No es un pase de Apple/Google Wallet (ver
// docs/CONTINUE.md): es una página que se puede poner en la pantalla de inicio.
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
    QRCode.toString(card.code, { type: "svg", margin: 0, color: { light: "#0000" } }),
    getLoyaltyInfo(settings),
    // Sin contraseña todavía: se le ofrece crearla desde aquí (lib/customer-account.ts).
    prisma.loyaltyCard.findUnique({
      where: { code: card.code },
      select: { customer: { select: { passwordHash: true, phone: true } } },
    }),
  ]);
  const firstName = card.customerName.trim().split(" ")[0];
  const canCreateAccount = !!account?.customer.phone && !account.customer.passwordHash;
  const [balance] = card.wallet;
  // Los puntos se usan en el carrito con la regla de Pet Shop, lo que vende la
  // tienda (lib/online-store.ts, quoteStorePoints).
  const { pointValue, rules } = settings.loyaltyRedeem;
  const redeem =
    settings.storeOpen && settings.publicBusinessUnits.includes("PET_SHOP") && rules.PET_SHOP.enabled ? rules.PET_SHOP : null;

  return (
    <StoreShell settings={settings} wide={false} mainClassName="max-w-[640px] px-4">
      <div className="flex flex-col gap-3.5">
        <PageTitle fallbackHref={storeHomeHref(settings)}>Tu tarjeta</PageTitle>
        {justRegistered && (
          <div role="status" className="rounded-[26px] bg-pdp-honey px-5 py-4">
            <p className="text-xl font-bold">¡Listo, ya tienes tu tarjeta!</p>
            <p>Pide en línea con tu teléfono y tus puntos se suman solos.</p>
          </div>
        )}

        <section aria-label="Tu saldo" data-testid="saldo-tarjeta" className="relative px-1 pb-2.5 pt-1.5">
          <div aria-hidden="true" className="absolute inset-x-1 bottom-2.5 top-1.5 rotate-3 rounded-[28px] bg-pdp-caramel-dark" />
          <div className="pdp-tarjeta pdp-tarjeta-saldo relative flex items-center justify-between gap-3.5 rounded-[28px] bg-pdp-ink p-[22px] text-pdp-cream">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-base text-pdp-honey">Club {settings.publicSiteName}</p>
              <h2 className="line-clamp-2 text-[30px] font-bold leading-[33px] [overflow-wrap:anywhere]">{firstName}</h2>
              {card.wallet.length === 1 ? (
                <>
                  <p className="mt-[18px] text-[clamp(34px,13vw,54px)] font-bold leading-none tabular-nums text-pdp-honey">{pesos(balance.value)}</p>
                  <p>{puntos(balance.points)}</p>
                  {balance.expiresNext && <ExpiresNext {...balance.expiresNext} />}
                </>
              ) : (
                <dl className="mt-3 flex flex-col gap-1.5">
                  {card.wallet.map((w) => (
                    <div key={w.unit}>
                      <dt className="text-base leading-5">{w.label}</dt>
                      <dd className="tabular-nums">
                        <span className="text-[28px] font-bold leading-8 text-pdp-honey">{pesos(w.value)}</span>{" "}
                        <span className="whitespace-nowrap text-base">{puntos(w.points)}</span>
                      </dd>
                      {w.expiresNext && (
                        <dd>
                          <ExpiresNext {...w.expiresNext} />
                        </dd>
                      )}
                    </div>
                  ))}
                </dl>
              )}
            </div>
            <div
              role="img"
              aria-label="Código QR de tu tarjeta"
              className="flex-shrink-0 rounded-[18px] bg-white p-3 [&_svg]:h-[126px] [&_svg]:w-[126px] max-[359px]:[&_svg]:h-[104px] max-[359px]:[&_svg]:w-[104px]"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          </div>
        </section>

        {/* Lo que falta para el siguiente premio, por programa. */}
        {card.programs.length > 0 && (
          <section aria-label="Tus puntos" className={cn(PANEL, "flex flex-col gap-6")}>
            {card.programs.map((p) => (
              <NextReward key={p.program} program={p} label={card.programs.length > 1 ? p.label : null} info={info} />
            ))}
          </section>
        )}

        {(card.coupons.length > 0 || card.pendingWelcome) && (
          <section aria-labelledby="cupones-titulo" className="flex flex-col gap-3">
            <h2 id="cupones-titulo" className="sr-only">
              Tus cupones
            </h2>
            {card.coupons.map((c) => (
              <CouponPanel key={c.code} coupon={c} note={<span className="font-mono text-[15px]">{c.code}</span>}>
                {settings.storeOpen && c.storeUsable && (
                  <Link
                    href={`/tienda/carrito?cupon=${encodeURIComponent(c.code)}`}
                    aria-label={`Usar ${c.amount}: ${c.detail}`}
                    className="inline-flex h-[52px] flex-shrink-0 items-center rounded-2xl bg-pdp-ink px-5 text-[17px] font-semibold text-pdp-surface"
                  >
                    Usar
                  </Link>
                )}
              </CouponPanel>
            ))}
            {card.pendingWelcome && (
              <CouponPanel coupon={card.pendingWelcome} note="Se activa cuando confirmemos tu teléfono." pending />
            )}
          </section>
        )}

        <LoyaltyHowItWorks
          info={info}
          redeemText={
            redeem &&
            `Cada punto vale ${pesos(pointValue)}. Úsalos en tu carrito${
              redeem.minPurchase > 0 ? ` desde $${redeem.minPurchase.toLocaleString("es-MX")}` : ""
            }.`
          }
        />

        {/* Regresar a la tienda o al carrito. */}
        {settings.storeOpen && (
          <div className="grid grid-cols-2 gap-2.5">
            <Link href="/tienda" className={cn(outlineButton, "border-0 bg-pdp-ink text-pdp-surface hover:bg-pdp-ink")}>
              Ir a la tienda
            </Link>
            <Link href="/tienda/carrito" className={outlineButton}>
              Mi carrito
            </Link>
          </div>
        )}

        <InstallCardHint code={card.code} highlight={justRegistered} />

        {canCreateAccount && (
          <div className={cn(PANEL, "flex flex-col gap-3")}>
            <h2 className="text-[22px] font-bold leading-[26px]">Ve tu tarjeta desde cualquier celular</h2>
            <p>Crea una contraseña y entra con tu teléfono.</p>
            <Link href={`/cuenta/contrasena?tarjeta=${encodeURIComponent(card.code)}`} className={outlineButton}>
              Crear mi contraseña
            </Link>
          </div>
        )}
      </div>
    </StoreShell>
  );
}

// Los puntos que vencen primero (lib/loyalty-expiry.ts).
function ExpiresNext({ points, date }: { points: number; date: string }) {
  return (
    <p data-testid="puntos-vencen" className="text-sm text-pdp-cream/80">
      {puntos(points)} {points === 1 ? "vence" : "vencen"} el {formatDate(date)}
    </p>
  );
}

function NextReward({ program, label, info }: { program: LoyaltyProgramSummary; label: string | null; info: LoyaltyInfo }) {
  const { points, tier, nextTier } = program;
  // El premio del siguiente nivel, de la misma lista que anuncia el registro.
  const ladder = info.ladders.find((l) => l.label === null || l.label === program.label);
  const reward = nextTier ? ladder?.tiers.find((t) => t.points === nextTier.pointsRequired) : undefined;
  const prize = reward ? (rewardAmount(reward) ?? reward.reward) : null;
  return (
    <div className="flex flex-col gap-2.5">
      {label && <p className="font-semibold">{label}</p>}
      <h2 className="text-[22px] font-bold leading-[26px]">
        {!nextTier
          ? tier
            ? `Nivel ${tier.name}: ¡el más alto!`
            : "Tus puntos"
          : prize
            ? `${puntos(nextTier.missing)} más y ganas ${prize}`
            : `${puntos(nextTier.missing)} más y llegas a ${nextTier.name}`}
      </h2>
      {nextTier && (
        <div className="h-4 overflow-hidden rounded-full bg-pdp-tint-4" aria-hidden="true">
          <div
            className="pdp-llena h-full origin-left rounded-full bg-pdp-honey"
            style={{ width: `${Math.min(100, (points / nextTier.pointsRequired) * 100)}%` }}
          />
        </div>
      )}
      <p className="text-base">
        <span className="font-semibold">{points.toLocaleString("es-MX")} pts</span>
        {nextTier && ` de ${nextTier.pointsRequired.toLocaleString("es-MX")}`}
        {nextTier && tier && ` · nivel ${tier.name}`}
      </p>
      {tier?.benefits && <p className="text-base">{tier.benefits}</p>}
    </div>
  );
}

function CouponPanel({
  coupon,
  note,
  pending = false,
  children,
}: {
  coupon: CouponCard;
  note: React.ReactNode;
  // Bienvenida que espera la confirmación del teléfono.
  pending?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      data-testid={pending ? "bienvenida-pendiente" : "cupon-tarjeta"}
      className={cn(
        "flex items-center justify-between gap-3 rounded-[26px] px-5 py-4",
        pending ? "border-2 border-dashed border-pdp-caramel-dark" : "bg-pdp-tint-2"
      )}
    >
      <p className="min-w-0 break-words">
        <strong className="text-[30px] font-bold leading-[34px]">{coupon.amount}</strong>
        <br />
        {coupon.detail}
        <br />
        {note}
      </p>
      {children}
    </div>
  );
}
