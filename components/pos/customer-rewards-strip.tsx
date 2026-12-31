"use client";

import type { BusinessUnit } from "@prisma/client";
import { firstNameOf } from "@/lib/customer-confirm";
import type { CustomerOption } from "@/lib/customers";
import type { RedeemQuote } from "@/lib/loyalty-redeem-shared";
import { cn, formatCurrency } from "@/lib/utils";
import { CustomerConfirm, stripButtonClass } from "./customer-confirm";

const UNIT_LABEL: Record<BusinessUnit, string> = { CAFE: "Cafetería", PET_SHOP: "Pet Shop" };

// Puntos y cupones del cliente, arriba de las formas de pago. Primero se
// confirma quién es; luego cada recompensa es un botón. Los montos y motivos
// vienen del servidor (previewPointsRedemption).
export function CustomerRewardsStrip({
  customer,
  active,
  verified,
  onVerified,
  walletUnits,
  quotes,
  coupons,
  applied,
  onTogglePoints,
  onToggleCoupon,
}: {
  customer: CustomerOption;
  active: boolean;
  verified: boolean;
  onVerified: () => void;
  walletUnits: { unit: BusinessUnit; points: number }[];
  quotes: RedeemQuote[];
  coupons: { id: string; code: string; label: string }[];
  applied: "PUNTOS" | string | null; // "PUNTOS" o el id del cupón
  onTogglePoints: () => void;
  onToggleCoupon: (id: string) => void;
}) {
  const usable = quotes.reduce((sum, q) => sum + Math.round(q.amount * 100), 0) / 100;
  const used = applied === "PUNTOS" ? new Map(quotes.map((q) => [q.unit, q.points])) : new Map<BusinessUnit, number>();
  const count = (n: number) => `${n.toLocaleString("es-MX")} ${n === 1 ? "punto" : "puntos"}`;
  // Cada saldo solo paga su negocio: con los dos, se dicen por separado.
  const left = walletUnits.map((u) => ({ unit: u.unit, points: u.points - (used.get(u.unit) ?? 0) }));
  const balance =
    left.length > 1
      ? left.map((u) => `${UNIT_LABEL[u.unit]} ${u.points.toLocaleString("es-MX")}`).join(" · ")
      : left.length === 1
        ? count(left[0].points)
        : "";
  const reason =
    usable > 0 || walletUnits.length === 0
      ? null
      : quotes.find((q) => q.reason)?.reason ?? "Esta cuenta no tiene productos que se puedan pagar con puntos.";
  const detail = !balance
    ? `${coupons.length} ${coupons.length === 1 ? "cupón" : "cupones"}`
    : applied === "PUNTOS"
      ? `Le quedan ${balance}`
      : left.length > 1
        ? `Puntos: ${balance}`
        : balance;

  return (
    <div
      role="group"
      aria-label={`Recompensas de ${customer.name}`}
      data-testid="recompensas-cliente"
      // Tablet vertical: la columna es angosta y los botones van abajo.
      className="flex min-h-[4.75rem] flex-shrink-0 items-center gap-2 md:min-h-[8.25rem] md:flex-wrap lg:min-h-[4.75rem] lg:flex-nowrap rounded-2xl bg-warning-muted px-3 py-2 lg:px-4"
    >
      {!verified ? (
        <CustomerConfirm customer={customer} active={active} onConfirmed={onVerified} />
      ) : (
        <>
          <div className="min-w-[6.5rem] flex-1 leading-5 md:basis-full lg:basis-0">
            <p className="truncate text-base font-semibold">
              <span className="lg:hidden">{firstNameOf(customer.name)}</span>
              <span className="hidden lg:inline">{customer.name}</span>
            </p>
            <p className={cn("text-sm leading-4", reason ? "line-clamp-3" : "line-clamp-2")} data-testid="saldo-puntos" role="status">
              {detail}
              {reason && `. ${reason}`}
            </p>
          </div>
          {(usable > 0 || coupons.length > 0) && (
            // Muchos cupones se deslizan de lado: la franja no crece.
            <div className={cn("-my-1 flex min-w-0 gap-2 overflow-x-auto p-1 md:max-w-full", reason ? "max-w-[55%] lg:max-w-[55%]" : "max-w-[72%] lg:max-w-[72%]")}>
              {usable > 0 && (
                <button
                  type="button"
                  aria-pressed={applied === "PUNTOS"}
                  aria-label={`Usar ${formatCurrency(usable)} en puntos`}
                  className={cn(stripButtonClass, applied === "PUNTOS" && selectedClass)}
                  onClick={onTogglePoints}
                >
                  Usar {formatCurrency(usable)}
                  <span className="hidden lg:inline"> en puntos</span>
                </button>
              )}
              {coupons.map((coupon) => (
                <button
                  key={coupon.id}
                  type="button"
                  aria-pressed={applied === coupon.id}
                  aria-label={`Usar cupón ${coupon.label}, ${coupon.code}`}
                  title={coupon.code}
                  className={cn(stripButtonClass, applied === coupon.id && selectedClass)}
                  onClick={() => onToggleCoupon(coupon.id)}
                >
                  {coupon.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const selectedClass = "bg-primary text-primary-foreground hover:bg-primary";
