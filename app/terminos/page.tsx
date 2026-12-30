import type { Metadata } from "next";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getBusinessSettings } from "@/lib/settings";
import { formatCurrency, toWhatsAppNumber } from "@/lib/utils";
import { TERMS_UPDATED } from "@/lib/legal";
import { StoreShell } from "@/components/publico/store-shell";
import { displayPhone, payOptionsPhrase, paymentMethodsPhrase, publicAddress } from "@/lib/store-text";

// Términos de compra, cambios y devoluciones de la tienda (decisión del
// negocio: cambios dentro de los días de la configuración; ropa de segunda mano sin cambios;
// defecto de fábrica con reembolso). BORRADOR: revisar con contador o
// abogado. Cambiar TERMS_UPDATED (lib/legal.ts) al modificar el texto.
export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return {
    title: { absolute: `Términos, cambios y devoluciones · ${publicSiteName}` },
    description: `Cómo comprar en ${publicSiteName}: precios, entregas, pagos, cambios y devoluciones.`,
  };
}

export default async function TerminosPage() {
  const [settings, onlinePayment] = await Promise.all([getBusinessSettings(), isOnlinePaymentReady()]);
  const responsable = settings.razonSocial ?? settings.publicSiteName;
  const domicilio = publicAddress(settings);
  const days = settings.storeReturnDays;
  const daysText = `${days} ${days === 1 ? "día natural" : "días naturales"}`;
  // Cada número con su etiqueta y su enlace (WhatsApp → wa.me, teléfono → tel:).
  const link = "underline underline-offset-2 hover:text-pdp-caramel-dark";
  const contacto = [
    settings.whatsappPhone && (
      <span key="wa">
        WhatsApp{" "}
        <a href={`https://wa.me/${toWhatsAppNumber(settings.whatsappPhone)}`} target="_blank" rel="noopener noreferrer" className={link}>
          {displayPhone(settings.whatsappPhone)}
        </a>
      </span>
    ),
    settings.phone && (
      <span key="tel">
        teléfono{" "}
        <a href={`tel:${settings.phone.replace(/\D/g, "")}`} className={link}>
          {displayPhone(settings.phone)}
        </a>
      </span>
    ),
    settings.publicEmail && (
      <a key="mail" href={`mailto:${settings.publicEmail}`} className={link}>
        {settings.publicEmail}
      </a>
    ),
  ].filter(Boolean);

  return (
    <StoreShell settings={settings} wide={false}>
      <article className="flex flex-col gap-4 mt-5 rounded-pdp-panel bg-pdp-surface p-6 text-sm leading-relaxed">
        <h1 className="text-xl font-semibold">Términos, cambios y devoluciones</h1>
        <p>
          Estas condiciones aplican a las compras en la tienda en línea de <strong>{settings.publicSiteName}</strong>
          {responsable !== settings.publicSiteName ? ` (${responsable})` : ""}
          {domicilio ? `, con domicilio en ${domicilio}` : ""}.
          {contacto.length > 0 && (
            <>
              {" "}Contacto:{" "}
              {contacto.map((c, i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  {c}
                </span>
              ))}
              .
            </>
          )}
        </p>

        <h2 className="font-semibold">Precios y existencias</h2>
        <p>
          Los precios están en pesos mexicanos e incluyen IVA. Las existencias se confirman al recibir tu pedido; si
          algo se agotó, te avisamos antes de prepararlo y no se te cobra{onlinePayment ? " (o te reembolsamos si ya pagaste)" : ""}.
        </p>

        <h2 className="font-semibold">Pedidos, entrega y pago</h2>
        <ul className="list-disc pl-5">
          {settings.storePickupEnabled && <li>Recoger en tienda: te avisamos por WhatsApp cuando esté listo.</li>}
          {settings.storeDeliveryEnabled && (
            <li>
              Envío a domicilio
              {settings.deliveryZones.length === 1
                ? ` en ${settings.deliveryZones[0].name}: ${formatCurrency(settings.deliveryZones[0].fee)}${
                    settings.deliveryZones[0].freeFrom !== null
                      ? `; gratis en compras desde ${formatCurrency(settings.deliveryZones[0].freeFrom)}`
                      : ""
                  }`
                : `, según tu zona: ${settings.deliveryZones
                    .map(
                      (z) =>
                        `${z.name} ${formatCurrency(z.fee)}${z.freeFrom !== null ? ` (gratis desde ${formatCurrency(z.freeFrom)})` : ""}`
                    )
                    .join(", ")}`}
              .
            </li>
          )}
          <li>
            Pagas {payOptionsPhrase(settings, onlinePayment)}
            {settings.storePaymentMethods.length > 0
              ? `${onlinePayment ? "; en persona aceptamos" : ":"} ${paymentMethodsPhrase(settings.storePaymentMethods)}`
              : ""}
            .{!onlinePayment && " No cobramos nada en línea."}
          </li>
          {onlinePayment && (
            <li>
              El pago en línea es con tarjeta, en la página de Clip: nosotros no recibimos los datos de tu tarjeta. Tienes{" "}
              {PAY_WINDOW_MINUTES} minutos para pagar; si no se completa, el pedido se cancela y no se te cobra. Si se cancela un pedido ya
              pagado, te reembolsamos a la misma tarjeta.
            </li>
          )}
          <li>Puedes cancelar tu pedido sin costo antes de recibirlo; escríbenos por WhatsApp.</li>
        </ul>

        <h2 className="font-semibold">Cambios ({days} {days === 1 ? "día" : "días"})</h2>
        <p>
          Puedes cambiar un producto por otro dentro de los <strong>{daysText}</strong> siguientes a tu compra,
          presentando tu ticket o el folio de tu pedido, siempre que esté sin uso, completo y en su empaque original.
          Si el producto nuevo cuesta más, pagas la diferencia; si cuesta menos, te damos la diferencia en un cupón.
        </p>

        <h2 className="font-semibold">Ropa de segunda mano</h2>
        <p>
          Es pieza única y se vende en el estado que se describe y se ve en sus fotos:{" "}
          <strong>no tiene cambios ni devoluciones</strong>. Revísala{" "}
          {settings.storePickupEnabled && settings.storeDeliveryEnabled
            ? "al recogerla o al recibirla"
            : settings.storePickupEnabled
              ? "al recogerla"
              : "al recibirla"}
          ; si no corresponde a
          lo publicado, no la aceptes y no pagas.
        </p>

        <h2 className="font-semibold">Defectos de fábrica</h2>
        <p>
          Si un producto llega dañado o con defecto de fábrica, avísanos dentro de los {days} días siguientes con fotos y
          tu ticket o folio: te lo cambiamos o te devolvemos tu dinero, como prefieras.
        </p>

        <h2 className="font-semibold">Juguetes y seguridad</h2>
        <p>
          Elige el tamaño adecuado para tu mascota y supervísala mientras juega. Retira el juguete si se rompe o se
          desgasta.
        </p>

        <h2 className="font-semibold">Tus derechos</h2>
        <p>
          Nada de lo anterior limita tus derechos conforme a la Ley Federal de Protección al Consumidor. Si tienes una
          queja, escríbenos primero; también puedes acudir a la Procuraduría Federal del Consumidor (Profeco).
        </p>
        <p className="text-xs text-pdp-text-2">Última actualización: {TERMS_UPDATED}.</p>
      </article>
    </StoreShell>
  );
}
