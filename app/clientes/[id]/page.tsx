import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getCustomerDetail, getCustomerTagCounts, getKnownAllergenTags } from "@/lib/customers";
import { CustomerTagsEditor } from "@/components/clientes/customer-tags-editor";
import { WholesaleToggle } from "@/components/clientes/wholesale-toggle";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerForm } from "@/components/clientes/customer-form";
import { LoyaltyActions } from "@/components/clientes/loyalty-actions";
import { PasswordLink } from "@/components/clientes/password-link";
import { PetsEditor } from "@/components/clientes/pets-editor";
import { formatCurrency } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/time";
import { PROGRAM_LABELS } from "@/lib/loyalty-points";
import { orNotFound } from "@/lib/not-found";
import { getCustomerMessages } from "@/lib/reminder-results";

export const metadata: Metadata = { title: "Detalle de cliente" };

const POINTS_REASON_LABELS: Record<string, string> = {
  VENTA: "compra",
  CANCELACION: "venta anulada",
  CONVERSION: "conversión de sellos",
  REINICIO: "reinicio de ciclo",
};

export default async function DetalleClientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const employee = await requireAdminPage("/clientes");
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR"))) {
    redirect("/clientes");
  }

  const { id } = await params;
  const [customer, allergenTags, messages, knownTags] = await Promise.all([
    orNotFound(getCustomerDetail(id)),
    getKnownAllergenTags(),
    getCustomerMessages(id),
    getCustomerTagCounts(),
  ]);
  if (customer.mergedIntoId) redirect(`/clientes/${customer.mergedIntoId}`);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} crumb={customer.name}>
        <div className="mx-auto flex max-w-xl flex-col gap-4 p-6">
          <h1 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {customer.name}
            {customer.isWholesale ? <span className="rounded-full border px-2 py-0.5 text-xs font-medium">Mayorista</span> : null}
          </h1>

          <Card>
            <CardHeader>
              <CardTitle>Lealtad</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {customer.loyalty.map((p) => (
                <div key={p.program} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{p.label}</p>
                    <p>
                      <span className="font-semibold">{p.points} pts</span>
                      <span className="text-muted-foreground"> · {p.tier ? `nivel ${p.tier.name}` : "sin nivel"}</span>
                    </p>
                  </div>
                  {p.nextTier && (
                    <>
                      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${Math.min(100, (p.points / p.nextTier.pointsRequired) * 100)}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Faltan {p.nextTier.missing} pts para {p.nextTier.name}
                      </p>
                    </>
                  )}
                </div>
              ))}

              <div className="flex flex-col gap-1 border-t pt-3" data-testid="saldo-cliente">
                <p className="font-medium">Saldo para usar</p>
                {customer.wallet.units.map((w) => (
                  <p key={w.unit} className="flex justify-between gap-2">
                    <span>{PROGRAM_LABELS[w.unit]}</span>
                    <span className="text-right">
                      <span className="font-semibold">{formatCurrency(Math.max(0, w.value))}</span>
                      <span className="text-muted-foreground"> · {Math.max(0, w.points)} pts</span>
                      {w.expiresNext && (
                        <span className="block text-xs text-muted-foreground" data-testid="puntos-vencen">
                          {w.expiresNext.points} pts vencen el {formatDate(w.expiresNext.date)}
                        </span>
                      )}
                    </span>
                  </p>
                ))}
                <p className="text-xs text-muted-foreground">
                  Cada punto vale {formatCurrency(customer.wallet.pointValue)}. Usar puntos no baja su nivel.
                </p>
              </div>

              {(() => {
                const available = customer.coupons.filter(
                  (c) => c.status === "disponible" || c.status === "se activa al confirmar su teléfono"
                );
                const past = customer.coupons.filter((c) => !available.includes(c));
                return (
                  <>
                    <div className="flex flex-col gap-1 border-t pt-3" data-testid="recompensas-cliente">
                      <p className="font-medium">Recompensas disponibles</p>
                      {available.length === 0 && <p className="text-muted-foreground">Ninguna por ahora.</p>}
                      {available.map((c) => (
                        <p key={c.code} className="flex justify-between gap-2">
                          <span>
                            {c.label} <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
                          </span>
                          <span className={c.status === "disponible" ? "text-success" : "text-muted-foreground"}>
                            {c.status === "disponible" && c.expiresAt ? `vence ${formatDate(c.expiresAt)}` : c.status}
                          </span>
                        </p>
                      ))}
                    </div>
                    {past.length > 0 && (
                      <details className="border-t pt-3">
                        <summary className="cursor-pointer font-medium">Cupones anteriores</summary>
                        <ul className="mt-2 flex flex-col gap-1">
                          {past.map((c) => (
                            <li key={c.code} className="flex justify-between gap-2 text-xs">
                              <span>
                                {c.label} <span className="font-mono text-muted-foreground">{c.code}</span>
                              </span>
                              <span className="text-muted-foreground">
                                {c.status === "usado" && c.usedAt
                                  ? `usado ${formatDate(c.usedAt)}`
                                  : c.status === "vencido" && c.expiresAt
                                    ? `venció ${formatDate(c.expiresAt)}`
                                    : c.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </>
                );
              })()}

              {customer.walletHistory.length > 0 && (
                <details className="border-t pt-3">
                  <summary className="cursor-pointer font-medium">Movimientos del saldo</summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {customer.walletHistory.map((e) => (
                      <li key={e.id} className="flex justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          {formatDateTime(e.createdAt)} · {e.label} ·{" "}
                          {e.saleId ? (
                            <Link href={`/ventas/${e.saleId}`} className="underline underline-offset-2">
                              {e.reason}
                            </Link>
                          ) : (
                            e.reason
                          )}
                        </span>
                        <span className={e.points < 0 ? "text-destructive" : ""}>
                          {e.points > 0 ? `+${e.points}` : e.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {customer.pointsHistory.length > 0 && (
                <details className="border-t pt-3">
                  <summary className="cursor-pointer font-medium">Movimientos de puntos (nivel)</summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {customer.pointsHistory.map((e) => (
                      <li key={e.id} className="flex justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          {formatDateTime(e.createdAt)} · {e.label} · {POINTS_REASON_LABELS[e.reason] ?? e.reason}
                        </span>
                        <span className={e.points < 0 ? "text-destructive" : ""}>
                          {e.points > 0 ? `+${e.points}` : e.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <PasswordLink
                employeeId={employee.id}
                customerId={customer.id}
                phone={customer.phone}
                passwordSetAt={customer.passwordSetAt}
              />
              {customer.loyaltyCode && (
                <LoyaltyActions
                  customerId={customer.id}
                  phone={customer.phone}
                  loyaltyCode={customer.loyaltyCode}
                  welcomeCouponCode={customer.welcomeCoupon && !customer.welcomeCoupon.used ? customer.welcomeCoupon.code : null}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Etiquetas</CardTitle>
            </CardHeader>
            <CardContent>
              <CustomerTagsEditor customerId={customer.id} initial={customer.tags} known={knownTags.map((t) => t.tag)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mayoreo</CardTitle>
            </CardHeader>
            <CardContent>
              <WholesaleToggle customerId={customer.id} initial={customer.isWholesale} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mascotas</CardTitle>
            </CardHeader>
            <CardContent>
              <PetsEditor
                employeeId={employee.id}
                customerId={customer.id}
                pets={customer.pets}
                allergenSuggestions={allergenTags}
              />
            </CardContent>
          </Card>

          <CustomerForm employeeId={employee.id} customer={customer} />

          <Card>
            <CardHeader>
              <CardTitle>Top productos</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {customer.topProducts.length === 0 && (
                <p className="text-sm text-muted-foreground">Sin compras completadas todavía.</p>
              )}
              {customer.topProducts.map((item, index) => (
                <div key={item.productVariantId} className="flex items-center justify-between text-sm">
                  <span>
                    {index + 1}. {item.productName} — {item.variantName}
                  </span>
                  <span className="text-muted-foreground">
                    {item.quantityPurchased}×
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Historial de compras</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {customer.sales.length === 0 && (
                <p className="text-sm text-muted-foreground">Sin compras todavía.</p>
              )}
              {customer.sales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between text-sm">
                  <span>{formatDateTime(sale.createdAt)}</span>
                  <span>{formatCurrency(sale.total)}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mensajes</CardTitle>
              <p className="text-sm text-muted-foreground">
                Lo que se le ha mandado por WhatsApp: recordatorios, avisos de pedidos, cumpleaños y tarjeta.
              </p>
            </CardHeader>
            <CardContent>
              {messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no se le ha mandado nada.</p>
              ) : (
                <ul className="divide-y divide-border text-sm" data-testid="cliente-mensajes">
                  {messages.map((m) => (
                    <li key={m.id} className="flex flex-col gap-0.5 py-2">
                      <span className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium">{m.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(m.at)} · {m.status}
                        </span>
                      </span>
                      {m.text && <span className="whitespace-pre-line text-muted-foreground">{m.text}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
    </AuthenticatedShell>
  );
}
