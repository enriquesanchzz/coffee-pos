import { toWhatsAppNumber } from "./utils";

// Clientes que se registraron en línea y esperan que alguien confirme su
// teléfono (barra de módulos, components/layout/web-signups.tsx).

// Pasado este plazo dejan de avisar en la barra; se siguen confirmando al
// elegir al cliente en el POS.
export const WEB_SIGNUP_ALERT_DAYS = 30;

export type WebSignup = {
  id: string;
  name: string;
  phone: string;
  createdAt: string;
  // Aceptó recibir WhatsApp: el aviso le puede llegar solo.
  whatsappOptIn: boolean;
};

export function webSignupsLabel(count: number): string {
  return count === 1 ? "1 cliente por confirmar" : `${count} clientes por confirmar`;
}

export function webSignupsToast(arrived: number): string {
  return arrived === 1
    ? "Se registró un cliente en línea. Confirma su teléfono."
    : `Se registraron ${arrived} clientes en línea. Confirma sus teléfonos.`;
}

// WhatsApp para preguntarle al cliente si el teléfono es suyo.
export function confirmPhoneHref(signup: { name: string; phone: string }, siteName: string): string | null {
  const digits = toWhatsAppNumber(signup.phone);
  if (!digits) return null;
  const text = `Hola ${signup.name.trim().split(" ")[0]}, te registraste en ${siteName}. ¿Nos confirmas que este es tu WhatsApp?`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
