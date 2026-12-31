import { cardCodeFromScan } from "./pos-quick";

// Confirmar que quien está en caja es el cliente elegido, antes de usar sus
// puntos o cupones: con su celular o con el QR de su tarjeta. Puras para
// probarlas sin navegador (tests/unit/customer-confirm.test.ts).

// Últimos 10 dígitos (sin espacios ni lada +52); null si no los completa.
export function phoneDigits(text: string | null | undefined): string | null {
  const digits = (text ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export type PhoneCheck = "incompleto" | "coincide" | "no-coincide";

export function checkPhone(typed: string, phone: string | null | undefined): PhoneCheck {
  const digits = typed.replace(/\D/g, "");
  const own = phoneDigits(phone);
  if (own && phoneDigits(digits) === own) return "coincide";
  // Con "+52" faltan todavía dos dígitos al llegar a 10.
  return digits.length < (typed.trim().startsWith("+") ? 12 : 10) ? "incompleto" : "no-coincide";
}

// "··· 01": distingue a dos clientes con el mismo nombre sin enseñar el
// número que después se le pide al cliente.
export function phoneEnding(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `··· ${digits.slice(-2)}` : null;
}

// "otra-cosa": un QR que no es de una tarjeta (menú, Wi-Fi): se ignora.
export type CardCheck = "coincide" | "otro-cliente" | "otra-cosa";

export function checkCard(scanned: string, loyaltyCode: string | null | undefined): CardCheck {
  const code = cardCodeFromScan(scanned);
  if (!/^[A-Za-z0-9_-]{6,}$/.test(code)) return "otra-cosa";
  return loyaltyCode && code.toLowerCase() === loyaltyCode.toLowerCase() ? "coincide" : "otro-cliente";
}

export const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";
