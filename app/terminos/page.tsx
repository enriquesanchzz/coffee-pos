import type { Metadata } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { formatCurrency } from "@/lib/utils";
import { TERMS_UPDATED } from "@/lib/legal";
import { PublicShell } from "@/components/publico/public-shell";

// Términos de compra, cambios y devoluciones de la tienda (decisión del
// negocio: cambios dentro de 7 días; ropa de segunda mano sin cambios;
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
  const settings = await getBusinessSettings();
  const responsable = settings.razonSocial ?? settings.publicSiteName;
  const domicilio = settings.publicFullAddress ?? settings.address;
  const contacto = [settings.whatsappPhone && `WhatsApp ${settings.whatsappPhone}`, settings.phone && `teléfono ${settings.phone}`, settings.publicEmail]
    .filter(Boolean)
    .join(" · ");

  return (
    <PublicShell settings={settings}>
      <article className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-6 text-sm leading-relaxed shadow-sm">
        <h1 className="text-xl font-semibold">Términos, cambios y devoluciones</h1>
        <p>
          Estas condiciones aplican a las compras en la tienda en línea de <strong>{settings.publicSiteName}</strong>
          {responsable !== settings.publicSiteName ? ` (${responsable})` : ""}
          {domicilio ? `, con domicilio en ${domicilio}` : ""}.
          {contacto ? ` Contacto: ${contacto}.` : ""}
        </p>

        <h2 className="font-semibold">Precios y existencias</h2>
        <p>
          Los precios están en pesos mexicanos e incluyen IVA. Las existencias se confirman al recibir tu pedido; si
          algo se agotó, te avisamos antes de prepararlo y no se te cobra.
        </p>

        <h2 className="font-semibold">Pedidos, entrega y pago</h2>
        <ul className="list-disc pl-5">
          {settings.storePickupEnabled && <li>Recoger en tienda: te avisamos por WhatsApp cuando esté listo.</li>}
          {settings.storeDeliveryEnabled && (
            <li>
              Envío a domicilio{settings.storeDeliveryArea ? ` en ${settings.storeDeliveryArea}` : ""}:{" "}
              {formatCurrency(settings.storeDeliveryFee)}
              {settings.storeFreeDeliveryFrom !== null
                ? `, gratis en compras desde ${formatCurrency(settings.storeFreeDeliveryFrom)}`
                : ""}
              .
            </li>
          )}
          <li>Pagas al recoger o al recibir: efectivo, tarjeta o transferencia. No cobramos nada en línea.</li>
          <li>Puedes cancelar tu pedido sin costo antes de recibirlo; escríbenos por WhatsApp.</li>
        </ul>

        <h2 className="font-semibold">Cambios (7 días)</h2>
        <p>
          Puedes cambiar un producto por otro dentro de los <strong>7 días naturales</strong> siguientes a tu compra,
          presentando tu ticket o el folio de tu pedido, siempre que esté sin uso, completo y en su empaque original.
          Si el producto nuevo cuesta más, pagas la diferencia; si cuesta menos, te damos la diferencia en un cupón.
        </p>

        <h2 className="font-semibold">Ropa de segunda mano</h2>
        <p>
          Es pieza única y se vende en el estado que se describe y se ve en sus fotos:{" "}
          <strong>no tiene cambios ni devoluciones</strong>. Revísala al recogerla o al recibirla; si no corresponde a
          lo publicado, no la aceptes y no pagas.
        </p>

        <h2 className="font-semibold">Defectos de fábrica</h2>
        <p>
          Si un producto llega dañado o con defecto de fábrica, avísanos dentro de los 7 días siguientes con fotos y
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
        <p className="text-xs text-muted-foreground">Última actualización: {TERMS_UPDATED}.</p>
      </article>
    </PublicShell>
  );
}
