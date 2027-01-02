import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarDays, Check, ChevronRight, CreditCard, House, PawPrint, ShoppingBag, Store, Truck } from "lucide-react";
import { formatDeliveryDate, formatTimeSlot } from "@/lib/delivery-schedule-shared";
import { todayKey } from "@/lib/delivery-schedule";
import { getBusinessSettings } from "@/lib/settings";
import { getOrderByToken, getStoreVariants, variantLabel, type OnlineOrderView } from "@/lib/online-store";
import { orderEarnedPoints } from "@/lib/loyalty-points";
import { willSendWhatsApp } from "@/lib/whatsapp";
import { tintClass } from "@/lib/store-look";
import { prisma } from "@/lib/prisma";
import { orNotFound } from "@/lib/not-found";
import { cn, formatCurrency, formatStorePrice, toWhatsAppNumber } from "@/lib/utils";
import { formatDate, formatTime } from "@/lib/time";
import { syncOnlinePayment } from "@/lib/online-payments";
import { ProductPhoto } from "@/components/publico/product-photo";
import { PaymentWatcher } from "@/components/publico/payment-watcher";
import { OrderHeader } from "@/components/publico/order-header";
import { ReorderButton } from "@/components/publico/reorder-button";
import { StoreShell } from "@/components/publico/store-shell";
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
  // Sin pago en línea se paga al recibir: cancelado, no hubo cobro.
  if (!payment || payment.status === "VENCIDO") return "No se te cobró nada";
  if (payment.status === "REEMBOLSADO")
    return `Te reembolsamos ${formatCurrency(payment.amount)} a la tarjeta con la que pagaste; tu banco puede tardar unos días en mostrarlo.`;
  if (payment.status === "PAGADO" || payment.status === "REEMBOLSANDO")
    return `Te vamos a reembolsar ${formatCurrency(payment.amount)} a la tarjeta con la que pagaste.`;
  return "";
}

const PANEL = "rounded-pdp-panel bg-pdp-surface";
const PRIMARY =
  "flex min-h-[66px] w-full items-center justify-center gap-2.5 rounded-[20px] bg-pdp-ink px-6 text-[21px] font-bold text-pdp-surface active:scale-[.98]";
const ROW = "flex justify-between gap-3.5 text-base tabular-nums";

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
  const cancelled = order.status === "CANCELADO";
  const waiting = order.status === "POR_PAGAR";
  const delivered = order.status === "ENTREGADO";
  const ready = order.status === "LISTO";
  const open = order.status === "NUEVO" || ready;
  const failed = open && order.deliveryFailedAt !== null;
  const paid = order.payment?.status === "PAGADO";

  const [variants, points, notifies] = await Promise.all([
    getStoreVariants(order.items.map((i) => i.productVariantId)),
    open || delivered ? orderEarnedPoints(prisma, order.id) : 0,
    // "Listo para recoger" y "va en camino" son el mismo aviso para la tienda.
    order.status === "NUEVO" ? willSendWhatsApp(pickup ? "PEDIDO_LISTO" : "PEDIDO_EN_CAMINO") : false,
  ]);
  const photos = new Map(variants.map((v) => [v.id, v]));

  const contactPhone = settings.whatsappPhone ?? settings.phone;
  const storeAddress = publicAddress(settings);
  const storeHours = openingHours(settings);
  const storeWhatsApp = contactPhone ? toWhatsAppNumber(contactPhone) : null;
  const firstName = order.name.split(" ")[0];

  const title = cancelled
    ? "Pedido cancelado"
    : waiting
      ? "Falta tu pago"
      : failed
        ? "No pudimos entregarlo"
        : delivered
          ? `¡Gracias, ${firstName}!`
          : ready
            ? pickup
              ? "Ya puedes recogerlo"
              : "Va en camino"
            : "Recibimos tu pedido";
  const subtitle =
    order.status === "NUEVO" && !failed
      ? notifies
        ? `Te avisamos por WhatsApp cuando ${pickup ? "esté listo" : "vaya en camino"}.`
        : "Guarda este enlace para ver tu pedido."
      : null;
  // "En camino" es el estado "Listo para enviar" de Pedidos en línea.
  const steps = [
    { label: "Recibido", done: true, Icon: Check },
    { label: pickup ? "Listo" : "En camino", done: ready || delivered, Icon: pickup ? ShoppingBag : Truck },
    { label: pickup ? "Recogido" : "En tu casa", done: delivered, Icon: pickup ? Store : House },
  ];

  return (
    <StoreShell settings={settings} wide={false} mainClassName="max-w-[680px]">
      {order.payment && <PaymentWatcher token={token} state={waiting ? "esperando" : cancelled ? "cancelado" : "pagado"} />}
      <div className="flex flex-col gap-3.5">
        <OrderHeader
          token={token}
          title={title}
          doneTitle={order.status === "NUEVO" && !failed ? `¡Listo, ${firstName}!` : null}
          subtitle={subtitle}
          meta={`Pedido ${order.folio} · ${formatDate(order.createdAt)}, ${formatTime(order.createdAt, { hour: "numeric", minute: "2-digit" })}`}
        />

        {cancelled ? (
          <CancelledPanel order={order} />
        ) : waiting ? (
          <div className={cn(PANEL, "flex flex-col gap-3.5 p-5")} data-testid="pedido-por-pagar">
            <p className="text-lg leading-6">
              Paga antes de las {formatTime(order.payment!.expiresAt, { hour: "numeric", minute: "2-digit" })}. Mientras, te apartamos
              tus piezas; si no, el pedido se cancela solo.
            </p>
            {order.payment!.checkoutUrl && (
              <a href={order.payment!.checkoutUrl} className={PRIMARY}>
                <CreditCard className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
                Pagar {formatCurrency(order.payment!.amount)}
              </a>
            )}
            <p role="status" className="text-base text-pdp-text-2">
              ¿Ya pagaste? Espera unos segundos: esta página se actualiza sola.
            </p>
          </div>
        ) : failed ? (
          <p className={cn(PANEL, "flex items-start gap-3 p-5 text-lg leading-6")} data-testid="pedido-no-entregado">
            <AlertTriangle className="mt-0.5 h-6 w-6 flex-shrink-0 text-pdp-error" strokeWidth={2} aria-hidden="true" />
            <span>
              No pudimos entregar tu pedido{order.deliveryFailReason ? `: ${order.deliveryFailReason.replace(/\.$/, "")}` : ""}. Te
              escribimos por WhatsApp para acordar otro día de entrega.
            </span>
          </p>
        ) : (
          <ol className={cn(PANEL, "grid grid-cols-3 px-2 py-[18px]")} aria-label="Estado del pedido">
            {steps.map(({ label, done, Icon }) => (
              <li key={label} className={cn("flex flex-col items-center gap-2 text-center text-base", done ? "font-bold" : "text-pdp-text-2")}>
                <span
                  className={cn("flex h-12 w-12 items-center justify-center rounded-full text-pdp-ink", done ? "bg-pdp-honey" : "bg-pdp-tint-4")}
                >
                  <Icon className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
                </span>
                <span>
                  {label}
                  <span className="sr-only">{done ? " (hecho)" : " (pendiente)"}</span>
                </span>
              </li>
            ))}
          </ol>
        )}

        {!pickup && order.deliveryDate && open && !failed && (
          <p className="flex items-center gap-2.5 rounded-pdp-panel bg-pdp-tint-2 px-5 py-4 text-lg font-semibold" data-testid="pedido-fecha-entrega">
            <CalendarDays className="h-6 w-6 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
            {order.deliveryPoint ? "Te esperamos el" : "Llega el"} {formatDeliveryDate(order.deliveryDate, todayKey())}
            {order.deliveryTime && `, de ${formatTimeSlot(order.deliveryTime)}`}
          </p>
        )}

        {(open || delivered) && (
          <div
            className="pdp-dark flex items-center justify-between gap-3.5 rounded-pdp-panel bg-pdp-ink p-5 text-pdp-bg"
            data-testid={paid ? "pedido-pagado" : "pedido-total"}
          >
            <span className="text-lg">{paid ? "Pagado en línea" : delivered ? "Total" : pickup ? "Al recoger pagas" : "Al recibir pagas"}</span>
            <strong className="text-4xl leading-10 text-pdp-honey tabular-nums">
              {formatStorePrice(paid ? order.payment!.amount : order.total)}
            </strong>
          </div>
        )}
        {points > 0 && (
          <Link
            href="/cuenta"
            className="flex min-h-16 items-center justify-between gap-3 rounded-pdp-panel bg-pdp-tint-3 px-5 py-4 text-lg"
            data-testid="pedido-puntos"
          >
            <span>
              {delivered ? "Sumaste" : "Y sumas"} <strong>{points.toLocaleString("es-MX")} {points === 1 ? "punto" : "puntos"}</strong>
            </span>
            <ChevronRight className="h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
          </Link>
        )}

        <div className={cn(PANEL, "px-[18px] pb-3 pt-2")}>
          <ul aria-label="Productos del pedido">
            {order.items.map((item) => {
              const photo = photos.get(item.productVariantId);
              return (
                <li key={item.id} className="flex items-center gap-3 border-b border-pdp-border py-2.5">
                  <span
                    className={cn(
                      "flex h-[54px] w-[54px] flex-shrink-0 items-center justify-center overflow-hidden rounded-[14px]",
                      tintClass(photo?.tint ?? 0)
                    )}
                  >
                    {photo?.imageUrl ? (
                      <ProductPhoto url={photo.imageUrl} cutout={photo.cutoutUrl} width={54} height={54} pad="p-1" />
                    ) : (
                      <PawPrint className="h-6 w-6 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-base leading-5">
                    {item.quantity} × {variantLabel(item.productName, item.variantName)}
                  </span>
                  <strong className="text-[17px] tabular-nums">{formatStorePrice(item.unitPrice * item.quantity)}</strong>
                </li>
              );
            })}
          </ul>
          <dl className="flex flex-col gap-2 pt-3">
            {order.discount && (
              <div className={cn(ROW, "text-pdp-ok")} data-testid="pedido-descuento">
                <dt>{order.pointsUsed > 0 ? "Tus puntos" : `Descuento${order.discount.label && ` · ${order.discount.label}`}`}</dt>
                <dd className="font-bold">−{formatStorePrice(order.discount.amount)}</dd>
              </div>
            )}
            {!pickup && (
              <div className={ROW}>
                <dt>Envío</dt>
                <dd>{order.deliveryFee === 0 ? "Gratis" : formatStorePrice(order.deliveryFee)}</dd>
              </div>
            )}
            {(waiting || cancelled) && (
              <div className={cn(ROW, "font-bold")}>
                <dt>Total</dt>
                <dd>{formatStorePrice(order.total)}</dd>
              </div>
            )}
          </dl>
          {!cancelled && (
            <div className="mt-3 flex flex-col gap-1 border-t border-pdp-border pt-3 text-base leading-[22px]">
              {pickup ? (
                <>
                  <p>
                    Recoges en tienda
                    {storeAddress && (
                      <>
                        :{" "}
                        <a href={mapsUrl(storeAddress)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                          {displayAddress(storeAddress)}
                        </a>
                      </>
                    )}
                  </p>
                  {storeHours && <p className="text-pdp-text-2">Horario: {storeHours}</p>}
                </>
              ) : (
                <p className="break-words">
                  {order.deliveryPoint ? order.address : `Te lo llevamos a: ${order.address}`}
                  {order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ""}
                </p>
              )}
              {order.notes && <p className="break-words text-pdp-text-2">Nota: {order.notes}</p>}
            </div>
          )}
        </div>

        {cancelled && settings.storeOpen && (
          <ReorderButton
            items={order.items.map((i) => ({
              variantId: i.productVariantId,
              name: variantLabel(i.productName, i.variantName),
              quantity: i.quantity,
            }))}
          />
        )}

        {survey && (
          <section id="opinion" aria-labelledby="opinion-titulo" className={cn(PANEL, "flex scroll-mt-4 flex-col gap-3 p-5")}>
            <h2 id="opinion-titulo" className="text-[22px] font-bold leading-[26px]">
              {survey.state === "contestada" ? "Gracias por tu opinión" : "¿Cómo te fue?"}
            </h2>
            {survey.state === "contestada" ? (
              <p className="text-base text-pdp-text-2" data-testid="encuesta-contestada">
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
            className="inline-flex min-h-12 items-center self-center text-[17px] font-semibold underline underline-offset-4"
          >
            {open || waiting ? "¿Cambiar o cancelar? Escríbenos" : "Escríbenos por WhatsApp"}
          </a>
        )}
      </div>
    </StoreShell>
  );
}

function CancelledPanel({ order }: { order: OnlineOrderView }) {
  const money = refundText(order.payment);
  return (
    <div className="flex flex-col gap-1.5 rounded-pdp-panel bg-pdp-tint-1 p-5 text-[17px] leading-6" data-testid="pedido-cancelado">
      {money && <p className={cn("font-bold", order.payment && order.payment.status !== "VENCIDO" ? "text-lg leading-6" : "text-2xl leading-7")}>{money}</p>}
      {order.cancelReason && <p className="break-words">Motivo: {order.cancelReason}</p>}
      {order.pointsUsed > 0 && (
        <p className="font-bold">
          {order.pointsUsed === 1 ? "Tu punto ya regresó" : `Tus ${order.pointsUsed.toLocaleString("es-MX")} puntos ya regresaron`}
        </p>
      )}
    </div>
  );
}
