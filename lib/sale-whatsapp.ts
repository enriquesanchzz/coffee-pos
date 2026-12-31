import { formatLongDate } from "./time";
import { formatCurrency, toWhatsAppNumber } from "./utils";

// "Enviar por WhatsApp" de la confirmación: folio, productos y total. Sin
// enlace al ticket (/pos/ticket es interno). null si el teléfono no sirve.
export function saleWhatsAppHref({
  phone,
  businessName,
  folio,
  items,
  total,
}: {
  phone: string | null | undefined;
  businessName: string;
  folio: string;
  items: { name: string; quantity: number }[];
  total: number;
}): string | null {
  const digits = phone ? toWhatsAppNumber(phone) : null;
  if (!digits) return null;
  const message = [
    `¡Gracias por tu compra en ${businessName}!`,
    `Folio ${folio}`,
    ...items.map((i) => `${i.quantity} × ${i.name}`),
    `Total ${formatCurrency(total)}`,
  ].join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Lo mismo para un apartado: anticipo, saldo y hasta cuándo recogerlo.
export function layawayWhatsAppHref({
  phone,
  businessName,
  folio,
  items,
  total,
  paid,
  remaining,
  dueAt,
}: {
  phone: string | null | undefined;
  businessName: string;
  folio: string;
  items: { name: string; quantity: number }[];
  total: number;
  paid: number;
  remaining: number;
  dueAt: string;
}): string | null {
  const digits = phone ? toWhatsAppNumber(phone) : null;
  if (!digits) return null;
  const message = [
    `Tu apartado en ${businessName}`,
    `Folio ${folio}`,
    ...items.map((i) => `${i.quantity} × ${i.name}`),
    `Total ${formatCurrency(total)}`,
    `Anticipo ${formatCurrency(paid)}`,
    `Saldo pendiente ${formatCurrency(remaining)}`,
    `Recoger a más tardar el ${formatLongDate(dueAt)}`,
  ].join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
