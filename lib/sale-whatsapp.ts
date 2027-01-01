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

// "Escribirle por WhatsApp" en Apartados: lo que falta y hasta cuándo.
export function layawayReminderHref({
  phone,
  name,
  businessName,
  folio,
  items,
  remaining,
  dueAt,
}: {
  phone: string | null | undefined;
  name: string;
  businessName: string;
  folio: string;
  items: { name: string; quantity: number }[];
  remaining: number;
  dueAt: string | Date | null;
}): string | null {
  const digits = phone ? toWhatsAppNumber(phone) : null;
  if (!digits) return null;
  const message = [
    `¡Hola, ${name.split(" ")[0]}! Te escribimos de ${businessName} por tu apartado ${folio}:`,
    ...items.map((i) => `${i.quantity} × ${i.name}`),
    remaining > 0 ? `Te queda por pagar ${formatCurrency(remaining)}.` : "Ya está pagado: pasa por él cuando quieras.",
    ...(remaining > 0 && dueAt ? [`Tu fecha límite es el ${formatLongDate(dueAt)}.`] : []),
  ].join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
