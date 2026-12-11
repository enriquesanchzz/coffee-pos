import type { Metadata } from "next";
import { CheckCircle2, Circle, XCircle } from "lucide-react";
import { getBusinessSettings } from "@/lib/settings";
import { getOrderByToken } from "@/lib/online-store";
import { orNotFound } from "@/lib/not-found";
import { formatCurrency, toWhatsAppNumber } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { PublicShell } from "@/components/publico/public-shell";
import { StoreNav } from "@/components/publico/store-nav";
import { cn } from "@/lib/utils";
import { displayAddress, mapsUrl } from "@/lib/store-text";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Tu pedido · ${publicSiteName}` }, robots: { index: false } };
}

// Página del pedido para el cliente (el link no se puede adivinar: token).
export default async function TiendaPedidoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [settings, order] = await Promise.all([getBusinessSettings(), orNotFound(getOrderByToken(token))]);
  const pickup = order.fulfillment === "RECOGER";
  const steps = [
    { label: "Recibimos tu pedido", done: true },
    { label: pickup ? "Listo para recoger" : "Listo para enviar", done: order.status === "LISTO" || order.status === "ENTREGADO" },
    { label: pickup ? "Recogido" : "Entregado", done: order.status === "ENTREGADO" },
  ];
  const contactPhone = settings.whatsappPhone ?? settings.phone;
  const storeAddress = settings.publicFullAddress ?? settings.address;
  const storeWhatsApp = contactPhone ? toWhatsAppNumber(contactPhone) : null;
  const firstName = order.name.split(" ")[0];

  return (
    <PublicShell settings={settings} nav={settings.onlineStoreEnabled ? <StoreNav signupEnabled={settings.webSignupEnabled} /> : undefined}>
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-6 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pedido {order.folio}</p>
          <h1 className="text-xl font-semibold">
            {order.status === "CANCELADO" ? "Pedido cancelado" : `¡Gracias, ${firstName}!`}
          </h1>
          <p className="text-sm text-muted-foreground">{formatDateTime(order.createdAt)}</p>
        </div>

        {order.status === "CANCELADO" ? (
          <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm">
            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>
              Este pedido se canceló{order.cancelReason ? `: ${order.cancelReason}` : "."} Si tienes dudas, escríbenos.
            </span>
          </p>
        ) : (
          <ol className="flex flex-col gap-2" aria-label="Estado del pedido">
            {steps.map((step) => (
              <li key={step.label} className={cn("flex items-center gap-2 text-sm", !step.done && "text-muted-foreground")}>
                {step.done ? (
                  <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5" aria-hidden="true" />
                )}
                <span>
                  {step.label}
                  <span className="sr-only">{step.done ? " (hecho)" : " (pendiente)"}</span>
                </span>
              </li>
            ))}
          </ol>
        )}

        <ul className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.productName} <span className="text-muted-foreground">{item.variantName}</span>
              </span>
              <span className="tabular-nums">{formatCurrency(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
          {!pickup && (
            <li className="flex justify-between gap-2">
              <span>Envío</span>
              <span className="tabular-nums">{order.deliveryFee === 0 ? "Gratis" : formatCurrency(order.deliveryFee)}</span>
            </li>
          )}
          <li className="mt-1 flex justify-between gap-2 text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(order.total)}</span>
          </li>
        </ul>

        {pickup ? (
          <div className="flex flex-col gap-1 text-sm">
            <p>
              Recoges en tienda
              {storeAddress ? (
                <>
                  :{" "}
                  <a href={mapsUrl(storeAddress)} target="_blank" rel="noopener noreferrer" className="underline">
                    {displayAddress(storeAddress)}
                  </a>
                </>
              ) : null}{" "}
              y pagas ahí. Te avisamos por WhatsApp cuando esté listo.
            </p>
            {settings.publicHours && <p className="text-muted-foreground">Horario: {settings.publicHours}</p>}
          </div>
        ) : (
          <p className="text-sm">Te lo llevamos a: {order.address}. Pagas al recibir.</p>
        )}
        <p className="text-xs text-muted-foreground">Guarda esta página para ver cómo va tu pedido.</p>

        {storeWhatsApp && (
          <a
            href={`https://wa.me/${storeWhatsApp}?text=${encodeURIComponent(`Hola, tengo una pregunta sobre mi pedido ${order.folio}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted"
          >
            Escríbenos por WhatsApp
          </a>
        )}
      </div>
    </PublicShell>
  );
}
