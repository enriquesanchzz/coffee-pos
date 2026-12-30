import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarDays, CheckCircle2, Circle, CreditCard, XCircle } from "lucide-react";
import { formatDeliveryDate } from "@/lib/delivery-schedule-shared";
import { todayKey } from "@/lib/delivery-schedule";
import { getBusinessSettings } from "@/lib/settings";
import { getOrderByToken, type OnlineOrderView } from "@/lib/online-store";
import { prisma } from "@/lib/prisma";
import { orNotFound } from "@/lib/not-found";
import { formatCurrency, toWhatsAppNumber } from "@/lib/utils";
import { formatDateTime, formatTime } from "@/lib/time";
import { syncOnlinePayment } from "@/lib/online-payments";
import { PaymentWatcher } from "@/components/publico/payment-watcher";
import { pdpPrimaryButton, pdpSecondaryButton } from "@/components/publico/pdp-field";
import { StoreShell } from "@/components/publico/store-shell";
import { cn } from "@/lib/utils";
import { getSurveyForOrder } from "@/lib/reviews";
import { OrderSurveyForm } from "@/components/publico/order-survey-form";
import { displayAddress, mapsUrl, openingHours, publicAddress } from "@/lib/store-text";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Tu pedido · ${publicSiteName}` }, robots: { index: false } };
}

// Consulta a Clip sin que un Clip lento detenga la página: a los 6 s se
// muestra como va, y la página se vuelve a actualizar sola.
async function syncOrderPayment(token: string) {
  const sync = prisma.onlineOrder
    .findUnique({ where: { publicToken: token }, select: { status: true, onlinePayment: { select: { id: true } } } })
    .then((o) => (o?.status === "POR_PAGAR" && o.onlinePayment ? syncOnlinePayment({ id: o.onlinePayment.id }, 4_000) : undefined))
    .catch((err) => console.error("[clip] página del pedido", err));
  await Promise.race([sync, new Promise((resolve) => setTimeout(resolve, 6_000))]);
}

function refundText(payment: OnlineOrderView["payment"]) {
  if (!payment) return "";
  if (payment.status === "VENCIDO") return "No se te cobró nada. ";
  if (payment.status === "REEMBOLSADO")
    return `Te reembolsamos ${formatCurrency(payment.amount)} a la tarjeta con la que pagaste; tu banco puede tardar unos días en mostrarlo. `;
  if (payment.status === "PAGADO" || payment.status === "REEMBOLSANDO")
    return `Te vamos a reembolsar ${formatCurrency(payment.amount)} a la tarjeta con la que pagaste. `;
  return "";
}

// Página del pedido para el cliente (el link no se puede adivinar: token).
export default async function TiendaPedidoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Al regresar de Clip (o si recarga) se consulta cómo va su pago.
  if (/^[a-z0-9]{10,40}$/.test(token)) await syncOrderPayment(token);
  const [settings, order, survey] = await Promise.all([
    getBusinessSettings(),
    orNotFound(getOrderByToken(token)),
    getSurveyForOrder(token),
  ]);
  const pickup = order.fulfillment === "RECOGER";
  const steps = [
    { label: order.payment ? "Recibimos tu pedido y tu pago" : "Recibimos tu pedido", done: true },
    { label: pickup ? "Listo para recoger" : "Listo para enviar", done: order.status === "LISTO" || order.status === "ENTREGADO" },
    { label: pickup ? "Recogido" : "Entregado", done: order.status === "ENTREGADO" },
  ];
  const contactPhone = settings.whatsappPhone ?? settings.phone;
  const storeAddress = publicAddress(settings);
  const storeHours = openingHours(settings);
  const storeWhatsApp = contactPhone ? toWhatsAppNumber(contactPhone) : null;
  const firstName = order.name.split(" ")[0];
  const open = order.status === "NUEVO" || order.status === "LISTO";
  const waiting = order.status === "POR_PAGAR";
  const paid = order.payment?.status === "PAGADO";
  const failed = open && order.deliveryFailedAt !== null;

  return (
    <StoreShell settings={settings} wide={false}>
      {order.payment && <PaymentWatcher token={token} state={waiting ? "esperando" : order.status === "CANCELADO" ? "cancelado" : "pagado"} />}
      <div className="mt-5 flex flex-col gap-4 rounded-pdp-panel bg-pdp-surface p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-pdp-text-2">Pedido {order.folio}</p>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.3px]">
            {order.status === "CANCELADO" ? "Pedido cancelado" : waiting ? "Falta tu pago" : `¡Gracias, ${firstName}!`}
          </h1>
          <p className="text-sm text-pdp-text-2">{formatDateTime(order.createdAt)}</p>
        </div>

        {order.status === "CANCELADO" ? (
          <p className="flex items-start gap-2 rounded-[18px] border-2 border-pdp-caramel-dark p-3 text-sm">
            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
            <span>
              Este pedido se canceló{order.cancelReason ? `: ${order.cancelReason}` : "."} {refundText(order.payment)}Si tienes dudas,
              escríbenos.
            </span>
          </p>
        ) : waiting ? (
          <div className="flex flex-col gap-3" data-testid="pedido-por-pagar">
            <p className="text-sm">
              Tienes hasta las {formatTime(order.payment!.expiresAt, { hour: "numeric", minute: "2-digit" })} para pagar; mientras, te
              apartamos tus piezas. Si no se completa el pago, el pedido se cancela solo.
            </p>
            {order.payment!.checkoutUrl && (
              <a href={order.payment!.checkoutUrl} className={cn(pdpPrimaryButton, "min-h-14 gap-2")}>
                <CreditCard className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                Pagar {formatCurrency(order.payment!.amount)}
              </a>
            )}
            <p role="status" className="text-sm text-pdp-text-2">
              ¿Ya pagaste? Espera unos segundos: esta página se actualiza sola.
            </p>
          </div>
        ) : failed ? (
          <p className="flex items-start gap-2 rounded-[18px] border-2 border-pdp-caramel-dark p-3 text-sm" data-testid="pedido-no-entregado">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
            <span>
              No pudimos entregar tu pedido{order.deliveryFailReason ? `: ${order.deliveryFailReason.replace(/\.$/, "")}` : ""}. Te
              escribimos por WhatsApp para acordar otro día de entrega.
            </span>
          </p>
        ) : (
          <ol className="flex flex-col gap-2" aria-label="Estado del pedido">
            {steps.map((step) => (
              <li key={step.label} className={cn("flex items-center gap-2 text-sm", !step.done && "text-pdp-text-2")}>
                {step.done ? (
                  <CheckCircle2 className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                )}
                <span>
                  {step.label}
                  <span className="sr-only">{step.done ? " (hecho)" : " (pendiente)"}</span>
                </span>
              </li>
            ))}
          </ol>
        )}

        <ul className="flex flex-col gap-1 border-t border-pdp-border pt-3 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.productName} <span className="text-pdp-text-2">{item.variantName}</span>
              </span>
              <span className="tabular-nums">{formatCurrency(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
          {order.discount && (
            <li className="flex justify-between gap-2" data-testid="pedido-descuento">
              <span>Descuento{order.discount.label && <span className="text-pdp-text-2"> · {order.discount.label}</span>}</span>
              <span className="tabular-nums">−{formatCurrency(order.discount.amount)}</span>
            </li>
          )}
          {!pickup && (
            <li className="flex justify-between gap-2">
              <span>Envío</span>
              <span className="tabular-nums">{order.deliveryFee === 0 ? "Gratis" : formatCurrency(order.deliveryFee)}</span>
            </li>
          )}
          <li className="mt-1 flex justify-between gap-2 text-lg font-bold">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(order.total)}</span>
          </li>
          {paid && order.status !== "CANCELADO" && (
            <li className="flex justify-between gap-2 font-medium" data-testid="pedido-pagado">
              <span>Pagado en línea</span>
              <span className="tabular-nums">{formatCurrency(order.payment!.amount)}</span>
            </li>
          )}
        </ul>
        {order.status === "CANCELADO" && order.payment?.status === "VENCIDO" && settings.storeOpen && (
          <Link href="/tienda/carrito" className={cn(pdpPrimaryButton, "min-h-14")}>
            Volver a mi carrito
          </Link>
        )}

        {pickup ? (
          <div className="flex flex-col gap-1 text-sm">
            <p>
              Recoges en tienda
              {storeAddress ? (
                <>
                  :{" "}
                  <a href={mapsUrl(storeAddress)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                    {displayAddress(storeAddress)}
                  </a>
                </>
              ) : null}
              {order.payment ? null : " "}
{order.payment ? "." : "y pagas ahí."} Te avisamos por WhatsApp cuando esté listo.
            </p>
            {storeHours && <p className="text-pdp-text-2">Horario: {storeHours}</p>}
          </div>
        ) : (
          <p className="text-sm">
            Te lo llevamos a: {order.address}
            {order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ""}.{order.payment ? "" : " Pagas al recibir."}
          </p>
        )}
        {!pickup && order.deliveryDate && open && !failed && (
          <p className="flex items-center gap-2 rounded-[18px] bg-pdp-honey px-3 py-2 text-sm font-semibold" data-testid="pedido-fecha-entrega">
            <CalendarDays className="h-4 w-4 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
            Llega el {formatDeliveryDate(order.deliveryDate, todayKey())}
          </p>
        )}
        <p className="text-xs text-pdp-text-2">Guarda esta página para ver cómo va tu pedido.</p>

        {survey && (
          <section id="opinion" aria-labelledby="opinion-titulo" className="flex scroll-mt-4 flex-col gap-3 border-t border-pdp-border pt-4">
            <h2 id="opinion-titulo" className="text-lg font-semibold">
              {survey.state === "contestada" ? "Gracias por tu opinión" : "¿Cómo te fue?"}
            </h2>
            {survey.state === "contestada" ? (
              <p className="text-sm text-pdp-text-2" data-testid="encuesta-contestada">
                Ya recibimos tu calificación de este pedido. Si algo no salió bien, escríbenos y lo resolvemos.
              </p>
            ) : (
              <OrderSurveyForm token={token} products={survey.products} />
            )}
          </section>
        )}

        {storeWhatsApp && (
          <a
            href={`https://wa.me/${storeWhatsApp}?text=${encodeURIComponent(`Hola, tengo una pregunta sobre mi pedido ${order.folio}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(pdpSecondaryButton, "min-h-12 text-sm")}
          >
            Escríbenos por WhatsApp
          </a>
        )}
      </div>
    </StoreShell>
  );
}
