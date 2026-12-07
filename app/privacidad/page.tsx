import type { Metadata } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { PublicShell } from "@/components/publico/public-shell";

// Aviso de privacidad del registro en línea (LFPDPPP). BORRADOR: el negocio
// debe revisarlo con su contador o abogado antes de darlo por bueno. Toma
// el responsable y el domicilio de Configuración (razón social del ticket
// o el nombre del sitio, y la dirección del negocio). Nunca muestra el RFC.
export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Aviso de privacidad · ${publicSiteName}` } };
}

export default async function PrivacidadPage() {
  const settings = await getBusinessSettings();
  const responsable = settings.razonSocial ?? settings.publicSiteName;
  const contacto = [settings.phone && `al teléfono ${settings.phone}`, "en caja, en cualquiera de nuestras visitas"]
    .filter(Boolean)
    .join(" o ");

  return (
    <PublicShell settings={settings}>
      <article className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-6 text-sm leading-relaxed shadow-sm">
        <h1 className="text-xl font-semibold">Aviso de privacidad</h1>

        <p>
          <strong>{responsable}</strong>
          {settings.address ? `, con domicilio en ${settings.address},` : ""} es responsable del uso y protección de
          tus datos personales.
        </p>

        <h2 className="font-semibold">¿Qué datos recabamos?</h2>
        <p>
          Tu nombre, teléfono y, si nos la das, tu fecha de cumpleaños. De tus mascotas: nombre, especie, fecha de
          cumpleaños y alergias. Además, el historial de tus compras con nosotros para calcular tus puntos.
        </p>

        <h2 className="font-semibold">¿Para qué los usamos?</h2>
        <p>Finalidades necesarias para darte el servicio:</p>
        <ul className="list-disc pl-5">
          <li>Crear y administrar tu tarjeta de lealtad, tus puntos, niveles y cupones.</li>
          <li>Identificarte en caja.</li>
          <li>Avisarte si un producto contiene algo a lo que tu mascota es alérgica.</li>
          <li>Darte cupones de cumpleaños tuyos y de tus mascotas.</li>
        </ul>
        <p>
          Finalidad adicional, solo si la aceptas en el registro: enviarte por WhatsApp tu tarjeta, tus puntos,
          recordatorios y promociones. Puedes pedir que dejemos de enviarte mensajes en cualquier momento.
        </p>

        <h2 className="font-semibold">¿Compartimos tus datos?</h2>
        <p>
          No vendemos ni compartimos tus datos con terceros para sus propios fines. Los mensajes de WhatsApp se envían
          a través de Meta Platforms (WhatsApp), únicamente para hacerte llegar esos mensajes.
        </p>

        <h2 className="font-semibold">Tus derechos (ARCO)</h2>
        <p>
          Puedes acceder a tus datos, corregirlos, cancelarlos u oponerte a su uso, así como revocar tu consentimiento,
          solicitándolo {contacto}. Te responderemos en un plazo máximo de 20 días hábiles.
        </p>

        <h2 className="font-semibold">Cambios a este aviso</h2>
        <p>Cualquier cambio a este aviso de privacidad se publicará en esta misma página.</p>
      </article>
    </PublicShell>
  );
}
