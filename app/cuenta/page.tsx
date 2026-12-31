import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, FileText, Heart, IdCard, Package } from "lucide-react";
import type { OnlineOrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/settings";
import { getSignedInCustomer } from "@/lib/customer-account";
import { formatCurrency } from "@/lib/utils";
import { onlineOrderTotal } from "@/lib/online-order-price";
import { formatDateTime } from "@/lib/time";
import { StoreShell } from "@/components/publico/store-shell";
import { BackButton } from "@/components/publico/back-button";
import { ChangePasswordForm, SignOutButton } from "@/components/publico/account-forms";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

const STATUS: Record<OnlineOrderStatus, string> = {
  POR_PAGAR: "Esperando tu pago",
  NUEVO: "Recibido",
  LISTO: "Listo",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const row =
  "flex min-h-[60px] items-center gap-3 rounded-[18px] bg-pdp-surface px-4 py-3 text-pdp-ink hover:outline hover:outline-1 hover:outline-pdp-ink";

// Cuenta del cliente: su tarjeta, favoritos, pedidos en línea y contraseña.
export default async function CuentaPage({ searchParams }: { searchParams: Promise<{ lista?: string }> }) {
  const me = await getSignedInCustomer();
  if (!me) redirect("/cuenta/entrar");
  const [settings, favorites, orders, { lista }] = await Promise.all([
    getBusinessSettings(),
    prisma.customerFavorite.count({ where: { customerId: me.id, product: { isActive: true } } }),
    prisma.onlineOrder.findMany({
      where: { customerId: me.id, kind: "PEDIDO" },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, folio: true, publicToken: true, status: true, subtotal: true, discountTotal: true, pointsDiscount: true, deliveryFee: true, createdAt: true },
    }),
    searchParams,
  ]);

  return (
    <StoreShell settings={settings} wide={false}>
      <BackButton label="Volver" fallbackHref={settings.storeOpen || settings.storeComingSoon ? "/tienda" : "/registro"} className="mt-5" />
      <div className="mb-6 mt-4">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">Hola, {me.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-pdp-text-2">Tu cuenta de {settings.publicSiteName}.</p>
      </div>
      {lista === "1" && (
        <p role="status" className="mb-4 rounded-[18px] bg-pdp-honey p-3 text-sm font-medium">
          Listo, guardamos tu contraseña.
        </p>
      )}

      <nav aria-label="Mi cuenta" className="flex flex-col gap-3">
        {me.cardCode ? (
          <Link href={`/lealtad/${me.cardCode}`} className={row}>
            <IdCard className="h-5 w-5 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
            <span className="flex-1">
              <span className="block font-semibold">Mi tarjeta de lealtad</span>
              <span className="block text-sm text-pdp-text-2">Tus puntos, nivel y cupones</span>
            </span>
            <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </Link>
        ) : (
          <p className="rounded-[18px] bg-pdp-surface p-4 text-sm">Pídenos por WhatsApp tu tarjeta digital y aquí la verás.</p>
        )}
        {settings.storeOpen && (
          <Link href="/tienda?favoritos=1" className={row}>
            <Heart className="h-5 w-5 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
            <span className="flex-1">
              <span className="block font-semibold">Mis favoritos</span>
              <span className="block text-sm text-pdp-text-2">
                {favorites === 0 ? "Aún no guardas ninguno" : favorites === 1 ? "1 producto" : `${favorites} productos`}
              </span>
            </span>
            <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
        <Link href="/terminos#lealtad" className={row}>
          <FileText className="h-5 w-5 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
          <span className="flex-1">
            <span className="block font-semibold">Reglas del programa de lealtad</span>
            <span className="block text-sm text-pdp-text-2">Cómo ganas y usas tus puntos y cupones</span>
          </span>
          <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </Link>
      </nav>

      {orders.length > 0 && (
        <section aria-labelledby="pedidos-titulo" className="mt-8">
          <h2 id="pedidos-titulo" className="mb-3 text-lg font-semibold">
            Mis pedidos
          </h2>
          <ul className="flex flex-col gap-2">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/tienda/pedido/${o.publicToken}`} className={row}>
                  <Package className="h-5 w-5 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                  <span className="flex-1">
                    <span className="block font-semibold">
                      {o.folio} · {STATUS[o.status]}
                    </span>
                    <span className="block text-sm text-pdp-text-2">{formatDateTime(o.createdAt)}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatCurrency(onlineOrderTotal(o))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="contrasena-titulo" className="mt-8 rounded-pdp-panel bg-pdp-surface p-4">
        <h2 id="contrasena-titulo" className="mb-3 text-lg font-semibold">
          Cambiar contraseña
        </h2>
        <ChangePasswordForm phone={me.phone} />
      </section>

      <div className="mt-6 flex justify-center">
        <SignOutButton />
      </div>
    </StoreShell>
  );
}
