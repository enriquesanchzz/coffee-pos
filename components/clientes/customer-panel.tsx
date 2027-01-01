import Link from "next/link";
import { getCustomerDetail, getCustomerTagCounts, getKnownAllergenTags, loyaltyTierLine } from "@/lib/customers";
import { PROGRAM_LABELS } from "@/lib/loyalty-points";
import { getCustomerMessages } from "@/lib/reminder-results";
import { formatDate, formatDateTime, formatShortDate } from "@/lib/time";
import { formatCurrency, pluralize } from "@/lib/utils";
import { textActionClass } from "@/components/layout/module-classes";
import { BigAmount, Fact, Facts } from "@/components/layout/module-screen";
import { PanelDetails, PanelSection } from "@/components/layout/panel-section";
import { RoutedPanel } from "@/components/layout/routed-split";
import { CustomerTagsEditor } from "./customer-tags-editor";
import { EditCustomerButton } from "./edit-customer-button";
import { PasswordLink } from "./password-link";
import { PetsEditor } from "./pets-editor";
import { SendCardWhatsApp } from "./send-card-whatsapp";
import { WholesaleToggle } from "./wholesale-toggle";

const POINTS_REASON_LABELS: Record<string, string> = {
  VENTA: "compra",
  CANCELACION: "venta anulada",
  CONVERSION: "conversión de sellos",
  REINICIO: "reinicio de ciclo",
};
const RECENT_SALES = 5;

export async function CustomerPanel({ customerId, employeeId }: { customerId: string; employeeId: string }) {
  const [customer, allergenTags, messages, knownTags] = await Promise.all([
    getCustomerDetail(customerId),
    getKnownAllergenTags(),
    getCustomerMessages(customerId),
    getCustomerTagCounts(),
  ]);
  const tier = loyaltyTierLine(customer.loyalty);
  const units = customer.wallet.units.map((w) => ({ ...w, points: Math.max(0, w.points), value: Math.max(0, w.value) }));
  const available = customer.coupons.filter((c) => c.status === "disponible" || c.status === "se activa al confirmar su teléfono");
  const past = customer.coupons.filter((c) => !available.includes(c));
  const welcomeCode = customer.welcomeCoupon && !customer.welcomeCoupon.used ? customer.welcomeCoupon.code : null;

  return (
    <RoutedPanel
      title={customer.name}
      folio={[customer.phone ?? "Sin teléfono", customer.isWholesale && "Mayorista"].filter(Boolean).join(" · ")}
      actions={
        <>
          {customer.loyaltyCode &&
            (customer.phone ? (
              <SendCardWhatsApp customerId={customer.id} phone={customer.phone} loyaltyCardCode={customer.loyaltyCode} welcomeCouponCode={welcomeCode} size="panel" />
            ) : (
              <p className="text-sm text-muted-foreground">Captura su teléfono para mandarle su tarjeta por WhatsApp.</p>
            ))}
          <EditCustomerButton employeeId={employeeId} customer={customer} />
        </>
      }
    >
      <BigAmount
        label={tier ? `Nivel ${tier}` : "Sin nivel"}
        value={pluralize(units.reduce((sum, w) => sum + w.points, 0), "punto")}
        note={units.map((w) => `${PROGRAM_LABELS[w.unit]} ${w.points}`).join(" · ")}
      />

      <PanelSection title="Mascotas">
        <PetsEditor employeeId={employeeId} customerId={customer.id} pets={customer.pets} allergenSuggestions={allergenTags} />
      </PanelSection>

      <PanelSection title="Cupones" testId="recompensas-cliente">
        {available.length === 0 && <p className="text-base text-muted-foreground">Ninguno por ahora.</p>}
        {available.map((c) => (
          <p key={c.code} className="flex justify-between gap-3 text-base">
            <span className="min-w-0 break-words">
              {c.label} <span className="block text-sm text-muted-foreground">{c.code}</span>
            </span>
            <span className="max-w-[50%] flex-shrink-0 text-right text-sm text-muted-foreground">
              {c.status === "disponible" && c.expiresAt ? `vence ${formatDate(c.expiresAt)}` : c.status}
            </span>
          </p>
        ))}
      </PanelSection>

      <PanelSection title="Últimas compras">
        {customer.sales.length === 0 && <p className="text-base text-muted-foreground">Sin compras todavía.</p>}
        <SaleRows sales={customer.sales.slice(0, RECENT_SALES)} />
        {customer.sales.length > RECENT_SALES && (
          <PanelDetails title="Ver más compras">
            <SaleRows sales={customer.sales.slice(RECENT_SALES)} />
          </PanelDetails>
        )}
      </PanelSection>

      <PanelSection title="Puntos">
        <div className="flex flex-col gap-3 text-base" data-testid="saldo-cliente">
          {units.map((w) => (
            <p key={w.unit} className="flex justify-between gap-3">
              <span>{PROGRAM_LABELS[w.unit]}</span>
              <span className="text-right">
                <span className="font-semibold tabular-nums">{formatCurrency(w.value)}</span>
                <span className="text-muted-foreground"> · {w.points} pts</span>
                {w.expiresNext && (
                  <span className="block text-sm text-muted-foreground" data-testid="puntos-vencen">
                    {w.expiresNext.points} pts vencen el {formatDate(w.expiresNext.date)}
                  </span>
                )}
              </span>
            </p>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Cada punto vale {formatCurrency(customer.wallet.pointValue)} y se usa en su negocio. Usarlos no baja su nivel.
        </p>
        {customer.loyalty.map(
          (p) =>
            p.nextTier && (
              <div key={p.program} className="flex flex-col gap-1">
                <p className="text-base">
                  Faltan {p.nextTier.missing} pts para {p.nextTier.name}
                  {customer.loyalty.length > 1 && ` en ${p.label}`}
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="h-full bg-primary dark:bg-foreground" style={{ width: `${Math.min(100, (p.points / p.nextTier.pointsRequired) * 100)}%` }} />
                </div>
              </div>
            )
        )}
        {customer.loyaltyCode && (
          <a href={`/lealtad/${customer.loyaltyCode}`} target="_blank" rel="noopener noreferrer" className={`${textActionClass} self-start`}>
            Ver tarjeta
          </a>
        )}
      </PanelSection>

      <div className="flex flex-col border-t border-border">
        {customer.walletHistory.length > 0 && (
          <PanelDetails title="Movimientos del saldo">
            <ul className="flex flex-col gap-2">
              {customer.walletHistory.map((e) => (
                <Movement key={e.id} points={e.points}>
                  {formatDateTime(e.createdAt)} · {e.label} ·{" "}
                  {e.saleId ? (
                    <Link href={`/ventas/${e.saleId}`} className="underline underline-offset-2">
                      {e.reason}
                    </Link>
                  ) : (
                    e.reason
                  )}
                </Movement>
              ))}
            </ul>
          </PanelDetails>
        )}
        {customer.pointsHistory.length > 0 && (
          <PanelDetails title="Movimientos de puntos (nivel)">
            <ul className="flex flex-col gap-2">
              {customer.pointsHistory.map((e) => (
                <Movement key={e.id} points={e.points}>
                  {formatDateTime(e.createdAt)} · {e.label} · {POINTS_REASON_LABELS[e.reason] ?? e.reason}
                </Movement>
              ))}
            </ul>
          </PanelDetails>
        )}
        {past.length > 0 && (
          <PanelDetails title="Cupones anteriores">
            <ul className="flex flex-col gap-2">
              {past.map((c) => (
                <li key={c.code} className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words">
                    {c.label} <span className="block text-muted-foreground">{c.code}</span>
                  </span>
                  <span className="flex-shrink-0 text-muted-foreground">
                    {c.status === "usado" && c.usedAt
                      ? `usado ${formatDate(c.usedAt)}`
                      : c.status === "vencido" && c.expiresAt
                        ? `venció ${formatDate(c.expiresAt)}`
                        : c.status}
                  </span>
                </li>
              ))}
            </ul>
          </PanelDetails>
        )}
        {customer.topProducts.length > 0 && (
          <PanelDetails title="Productos favoritos">
            <ol className="flex flex-col gap-2 text-base">
              {customer.topProducts.map((item) => (
                <li key={item.productVariantId} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">
                    {item.productName} — {item.variantName}
                  </span>
                  <span className="flex-shrink-0 tabular-nums text-muted-foreground">{item.quantityPurchased}×</span>
                </li>
              ))}
            </ol>
          </PanelDetails>
        )}
        <PanelDetails title="Mensajes enviados">
          {messages.length === 0 ? (
            <p className="text-base text-muted-foreground">Todavía no se le ha mandado nada.</p>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="cliente-mensajes">
              {messages.map((m) => (
                <li key={m.id} className="flex flex-col gap-1">
                  <span className="text-base font-medium">{m.label}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(m.at)} · {m.status}
                  </span>
                  {m.text && <span className="whitespace-pre-line break-words rounded-2xl bg-success-muted px-4 py-3 text-base">{m.text}</span>}
                </li>
              ))}
            </ul>
          )}
        </PanelDetails>
        <PanelDetails title="Etiquetas y mayoreo">
          <CustomerTagsEditor customerId={customer.id} initial={customer.tags} known={knownTags.map((t) => t.tag)} />
          <WholesaleToggle customerId={customer.id} initial={customer.isWholesale} />
        </PanelDetails>
        <PanelDetails title="Cuenta y contacto">
          <PasswordLink employeeId={employeeId} customerId={customer.id} phone={customer.phone} passwordSetAt={customer.passwordSetAt} />
          <Facts>
            <Fact label="WhatsApp">{customer.whatsappOptIn ? "Aceptó recibir mensajes" : "No ha aceptado mensajes"}</Fact>
            {customer.email && <Fact label="Correo">{customer.email}</Fact>}
            {customer.address && <Fact label="Domicilio">{customer.address}</Fact>}
            {customer.birthDate && <Fact label="Nació">{customer.birthDate.slice(0, 10).split("-").reverse().join("/")}</Fact>}
          </Facts>
        </PanelDetails>
      </div>
    </RoutedPanel>
  );
}

function SaleRows({ sales }: { sales: { id: string; createdAt: string; total: number; itemCount: number }[] }) {
  return (
    <ul className="flex flex-col">
      {sales.map((sale) => (
        <li key={sale.id}>
          <Link
            href={`/ventas/${sale.id}`}
            className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span>
              {formatShortDate(sale.createdAt)} · {pluralize(sale.itemCount, "producto")}
            </span>
            <span className="font-semibold tabular-nums">{formatCurrency(sale.total)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Movement({ points, children }: { points: number; children: React.ReactNode }) {
  return (
    <li className="flex justify-between gap-3 text-sm">
      <span className="min-w-0 break-words text-muted-foreground">{children}</span>
      <span className="flex-shrink-0 font-semibold tabular-nums">{points > 0 ? `+${points}` : points}</span>
    </li>
  );
}
