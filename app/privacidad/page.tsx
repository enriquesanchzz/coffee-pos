import type { Metadata } from "next";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { publicAddress } from "@/lib/store-text";
import { PRIVACY_UPDATED } from "@/lib/legal";

// Aviso de privacidad del registro en línea y la tienda (LFPDPPP). BORRADOR: el negocio
// debe revisarlo con su contador o abogado antes de darlo por bueno. Toma
// el responsable y el domicilio de Configuración (razón social del ticket
// o el nombre del sitio, y la dirección del negocio). Nunca muestra el RFC.
export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Aviso de privacidad · ${publicSiteName}` } };
}

export default async function PrivacidadPage() {
  const [settings, onlinePayment] = await Promise.all([getBusinessSettings(), isOnlinePaymentReady()]);
  const responsable = settings.razonSocial ?? settings.publicSiteName;
  const domicilio = publicAddress(settings);
  const canales = [
    settings.publicEmail && `al correo ${settings.publicEmail}`,
    settings.phone && `al teléfono ${settings.phone}`,
    "en la tienda",
  ].filter(Boolean) as string[];
  const contacto = canales.length > 1 ? `${canales.slice(0, -1).join(", ")} o ${canales.at(-1)}` : canales[0];

  return (
    <StoreShell settings={settings} wide={false}>
      <article className="flex flex-col gap-4 mt-5 rounded-pdp-panel bg-pdp-surface p-6 text-sm leading-relaxed">
        <h1 className="text-xl font-semibold">Aviso de privacidad</h1>

        <p>
          <strong>{responsable}</strong>
          {domicilio ? `, con domicilio en ${domicilio},` : ""} es responsable del uso y protección de tus datos
          personales, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.
        </p>

        <h2 className="font-semibold">¿Qué datos recabamos?</h2>
        <ul className="list-disc pl-5">
          <li>
            <strong>Tarjeta de lealtad:</strong> tu nombre, teléfono y, si nos la das, tu fecha de cumpleaños. De tus
            mascotas: nombre, especie, fecha de cumpleaños y alergias. Además, el historial de tus compras para
            calcular tus puntos.
          </li>
          <li>
            <strong>Pedidos en la tienda en línea:</strong> tu nombre, teléfono, la dirección de entrega (si eliges
            envío a domicilio), las notas que escribas y los productos que pides.
          </li>
          <li>
            <strong>Cuenta en línea:</strong> tu contraseña (la guardamos cifrada: nadie en la tienda puede verla) y los
            productos que guardas como favoritos.
          </li>
          <li>
            <strong>Buzón de quejas y sugerencias:</strong> tu mensaje y, solo si pides respuesta, tu nombre y
            WhatsApp.
          </li>
        </ul>
        <p>No recabamos datos personales sensibles ni datos financieros: los pagos se hacen en persona.</p>

        <h2 className="font-semibold">¿Para qué los usamos?</h2>
        <p>Finalidades necesarias para darte el servicio:</p>
        <ul className="list-disc pl-5">
          <li>Crear y administrar tu tarjeta de lealtad, tus puntos, niveles y cupones.</li>
          <li>Identificarte cuando compras.</li>
          <li>Dejarte entrar a tu cuenta con tu teléfono y contraseña desde cualquier celular.</li>
          <li>Recibir, preparar y entregar tus pedidos en línea, y avisarte cómo van.</li>
          <li>Atender cambios, devoluciones y aclaraciones, y responder lo que nos escribas en el buzón.</li>
          <li>Avisarte si un producto contiene algo a lo que tu mascota es alérgica.</li>
          <li>Darte cupones de cumpleaños tuyos y de tus mascotas.</li>
        </ul>
        <p>
          Finalidad adicional, solo si la aceptas: enviarte por WhatsApp tu tarjeta, tus puntos, recordatorios y
          promociones. Puedes pedir que dejemos de enviarte mensajes en cualquier momento, sin que eso afecte tu
          tarjeta ni tus pedidos.
        </p>

        <h2 className="font-semibold">¿Compartimos tus datos?</h2>
        <p>
          No vendemos ni compartimos tus datos con terceros para sus propios fines. Los mensajes de WhatsApp se envían
          a través de Meta Platforms (WhatsApp), únicamente para hacerte llegar esos mensajes. Si eliges envío a
          domicilio, quien entrega solo recibe tu nombre, teléfono y dirección para llevarte el pedido.
          {onlinePayment &&
            " Si pagas en línea, el pago lo procesa Clip en su propia página: ahí escribes los datos de tu tarjeta y nosotros no los recibimos."}
        </p>

        <h2 className="font-semibold">Datos en tu navegador</h2>
        <p>
          La tienda guarda tu carrito en tu propio navegador para que no se pierda. Para saber qué productos
          interesan y qué búsquedas no encuentran nada, contamos de forma anónima las visitas a la tienda: un número
          al azar guardado en tu navegador, la página de donde llegaste, los productos que ves o agregas al carrito y
          lo que buscas. No guardamos tu IP ni lo ligamos a tu nombre o teléfono, y se borra en poco más de un año.
          Si tu navegador tiene activado &quot;No rastrear&quot; no contamos nada. No usamos cookies de publicidad ni
          servicios de rastreo de terceros.
        </p>

        <h2 className="font-semibold">Tus derechos (ARCO) y cómo ejercerlos</h2>
        <p>
          Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso, así como revocar tu
          consentimiento o limitar su uso, solicitándolo {contacto}. Tu solicitud debe incluir:
        </p>
        <ul className="list-disc pl-5">
          <li>Tu nombre y el teléfono con el que te registraste, y un medio para responderte.</li>
          <li>
            Una identificación oficial (o, si lo pide alguien en tu nombre, la identificación de ambos y una carta
            poder).
          </li>
          <li>Qué derecho quieres ejercer y sobre qué datos.</li>
        </ul>
        <p>
          Te responderemos en un plazo máximo de 20 días hábiles por el mismo medio, y si procede, lo haremos efectivo
          dentro de los 15 días hábiles siguientes.
        </p>

        <h2 className="font-semibold">Cambios a este aviso</h2>
        <p>Cualquier cambio a este aviso de privacidad se publicará en esta misma página.</p>
        <p className="text-xs text-pdp-text-2">Última actualización: {PRIVACY_UPDATED}.</p>
      </article>
    </StoreShell>
  );
}
