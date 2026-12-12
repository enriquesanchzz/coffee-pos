import type { Metadata, Viewport } from "next";
import QRCode from "qrcode";
import { getPublicLoyaltyCard } from "@/lib/loyalty";
import { orNotFound } from "@/lib/not-found";
import { getBusinessSettings } from "@/lib/settings";
import { getThemeSettings } from "@/lib/theme";
import { PublicShell } from "@/components/publico/public-shell";
import { InstallCardHint } from "@/components/publico/install-card-hint";
import Link from "next/link";
import { prisma } from "@/lib/prisma";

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

// Página pública (sin sesión — la única de la app) de la tarjeta de
// lealtad de un cliente. El link se manda por WhatsApp al registrar al
// cliente (ver checkout-dialog.tsx / componente de /clientes/nuevo).
// No es un pase nativo de Apple/Google Wallet (eso requiere cuentas de
// desarrollador que el negocio no tiene todavía, ver docs/CONTINUE.md)
// — es una página web pensada para verse bien en el navegador del
// celular, con el mismo código QR que ya se usa para buscar al cliente
// en el checkout.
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
  const [card, settings] = await Promise.all([orNotFound(getPublicLoyaltyCard(code)), getBusinessSettings()]);
  const qrSvg = await QRCode.toString(card.code, { type: "svg", width: 180, margin: 1 });
  const firstName = card.customerName.trim().split(" ")[0];
  // Sin contraseña todavía: se le ofrece crearla desde aquí (lib/customer-account.ts).
  const account = await prisma.loyaltyCard.findUnique({
    where: { code: card.code },
    select: { customer: { select: { passwordHash: true, phone: true } } },
  });
  const canCreateAccount = !!account?.customer.phone && !account.customer.passwordHash;

  return (
    <PublicShell settings={settings}>
      {justRegistered && (
        <div className="mb-4 rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm">
          <p className="font-semibold">¡Listo, ya tienes tu tarjeta!</p>
          <p className="text-muted-foreground">
            En caja te buscamos por tu teléfono o con este QR.
          </p>
        </div>
      )}
      <InstallCardHint code={card.code} highlight={justRegistered} />
      <div className="w-full rounded-2xl border border-border bg-background p-6 shadow-sm">
        <h1 className="mt-1 text-center text-xl font-semibold">Hola, {firstName}</h1>
        <p className="text-center text-sm text-muted-foreground">Esta es tu tarjeta de lealtad</p>

        <div className="mt-6 flex justify-center" dangerouslySetInnerHTML={{ __html: qrSvg }} />

        <div className="mt-6 flex flex-col gap-4">
          {card.programs.map((p) => (
            <div key={p.program} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">{card.programs.length > 1 ? p.label : "Tus puntos"}</p>
                <p className="text-lg font-semibold">{p.points} pts</p>
              </div>
              {p.nextTier ? (
                <>
                  <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, (p.points / p.nextTier.pointsRequired) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.tier ? `Nivel ${p.tier.name} · ` : ""}te faltan {p.nextTier.missing} pts para {p.nextTier.name}
                  </p>
                </>
              ) : (
                p.tier && <p className="text-xs text-muted-foreground">Nivel {p.tier.name} — ¡el más alto!</p>
              )}
              {p.tier?.benefits && <p className="text-xs text-muted-foreground">{p.tier.benefits}</p>}
            </div>
          ))}
        </div>

        {card.coupons.length > 0 && (
          <div className="mt-6 flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/10 p-4 text-center">
            <p className="text-sm font-semibold">🎉 Tus cupones</p>
            {card.coupons.map((c) => (
              <div key={c.code}>
                <p className="text-sm">{c.label}</p>
                <p className="font-mono text-sm font-semibold">{c.code}</p>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Muéstralos en caja.</p>
          </div>
        )}

        {card.pendingWelcomePercent !== null && (
          <div className="mt-6 flex flex-col gap-1 rounded-xl border border-dashed border-primary/50 p-4 text-center">
            <p className="text-sm font-semibold">🎁 Cupón de bienvenida: {card.pendingWelcomePercent}%</p>
            <p className="text-xs text-muted-foreground">
              Se activa en tu primera visita: muestra esta tarjeta en caja y confirmamos tu teléfono.
            </p>
          </div>
        )}
      </div>
      {canCreateAccount && (
        <div className="mt-4 flex w-full flex-col gap-2 rounded-2xl border border-border bg-background p-4 text-sm">
          <p className="font-semibold">Ve tu tarjeta desde cualquier celular</p>
          <p className="text-muted-foreground">Crea una contraseña y entra con tu teléfono, aunque cambies de celular.</p>
          <Link
            href={`/cuenta/contrasena?tarjeta=${encodeURIComponent(card.code)}`}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 font-medium text-primary-foreground"
          >
            Crear mi contraseña
          </Link>
        </div>
      )}
    </PublicShell>
  );
}
