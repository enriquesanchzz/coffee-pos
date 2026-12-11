import { isValidEmail } from "./utils";

// Validaciones de datos de entrada compartidas por las Server Actions
// (QA-009). Lanzan Error con el mensaje para el usuario (ver safeAction).

// Teléfono de México: 10 dígitos, aceptando espacios, guiones, paréntesis
// y lada +52 (o +52 1) opcional. Regresa los 10 dígitos normalizados.
export function normalizePhoneMx(phone: string | undefined | null, label = "El teléfono"): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  let digits = raw.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+52")) digits = digits.slice(3);
  else if ((digits.length === 12 || digits.length === 13) && digits.startsWith("52")) digits = digits.slice(2);
  // Celular con el "1" de antes de 2019 ("+52 1 33 …", como lo copia
  // WhatsApp): se quita (S10).
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (!/^\d{10}$/.test(digits)) {
    throw new Error(`${label} debe tener 10 dígitos (ej. 341 123 4567).`);
  }
  return digits;
}

export function normalizeEmail(email: string | undefined | null): string | null {
  const value = email?.trim().toLowerCase();
  if (!value) return null;
  if (!isValidEmail(value)) {
    throw new Error("El email no es válido.");
  }
  return value;
}

// Montos de dinero: no negativos y con un tope que atrape errores de
// captura (un precio de $99,999,999 o un mínimo de orden negativo).
export function assertMoney(value: number | null | undefined, label: string, { max = 50_000, allowZero = true } = {}) {
  if (value === null || value === undefined) return;
  if (Number.isNaN(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${label} debe ser ${allowZero ? "mayor o igual a" : "mayor a"} cero.`);
  }
  if (value > max) {
    throw new Error(`${label} no puede ser mayor a $${max.toLocaleString("es-MX")}. Revisa el valor.`);
  }
}

// RFC mexicano: 12 dígitos (persona moral) o 13 (persona física). No se
// valida la homoclave de verdad (haría falta el algoritmo completo del
// SAT) — solo la forma, para atrapar errores de captura obvios.
export function normalizeRfc(rfc: string | undefined | null): string | null {
  const raw = rfc?.trim().toUpperCase().replace(/[\s-]/g, "");
  if (!raw) return null;
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(raw)) {
    throw new Error("El RFC no tiene un formato válido (ej. XAXX010101000).");
  }
  return raw;
}

// URL de imagen: vacía, una foto propia (/media/<uuid>.webp, ver
// lib/uploads.ts) o un link https:// externo (fotos dadas de alta antes de
// tener almacenamiento propio).
const MEDIA_URL = /^\/media\/[0-9a-f-]{36}\.webp$/;
// Galería de un producto: la primera es la principal (Product.imageUrl), las
// demás van a Product.imageUrls. Sin repetidas, máximo 8.
export function normalizeProductPhotos(urls: unknown): { imageUrl: string | null; imageUrls: string[] } {
  if (urls === undefined || urls === null) return { imageUrl: null, imageUrls: [] };
  if (!Array.isArray(urls)) throw new Error("Las fotos tienen un formato inválido.");
  const clean = [...new Set(urls.map((u) => normalizeImageUrl(typeof u === "string" ? u : "")).filter((u): u is string => !!u))];
  if (clean.length > 8) throw new Error("Máximo 8 fotos por producto.");
  return { imageUrl: clean[0] ?? null, imageUrls: clean.slice(1) };
}

export function normalizeImageUrl(url: string | undefined | null): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (MEDIA_URL.test(value)) return value;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("La imagen debe ser un link que empiece con https://");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("La imagen debe ser un link que empiece con https://");
  }
  return value;
}
