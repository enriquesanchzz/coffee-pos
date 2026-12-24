// Ofertas relámpago de la tienda en línea (lib/flash-sales.ts). Sin imports
// de servidor: lo usan la pantalla de Administración, la tienda (cuenta
// regresiva) y las pruebas unitarias.

export const FLASH_SALES_HREF = "/promociones/relampago";
export const MIN_FLASH_PERCENT = 5;
export const MAX_FLASH_PERCENT = 90;
export const MAX_FLASH_DAYS = 14;
export const MAX_FLASH_PRODUCTS = 100;
export const MAX_FLASH_UNIT_LIMIT = 999;
// Últimas piezas: la tienda dice "Quedan N en oferta" desde aquí.
export const FEW_LEFT = 10;

export class FlashSaleInputError extends Error {}

// Precio de oferta, en pesos enteros (redondeado), nunca menos de $1.
export function flashPrice(price: number, percent: number): number {
  return Math.max(1, Math.round(price * (1 - percent / 100)));
}

export type FlashSaleState = "programada" | "activa" | "terminada" | "cancelada";

export function flashSaleState(
  sale: { startsAt: Date; endsAt: Date; cancelledAt: Date | null },
  now: Date
): FlashSaleState {
  if (sale.cancelledAt) return "cancelada";
  if (now < sale.startsAt) return "programada";
  if (now < sale.endsAt) return "activa";
  return "terminada";
}

export const FLASH_STATE_LABELS: Record<FlashSaleState, string> = {
  programada: "Programada",
  activa: "En curso",
  terminada: "Terminada",
  cancelada: "Cancelada",
};

// Piezas que quedan en oferta: null = sin tope.
export function remainingUnits(limit: number | null, sold: number): number | null {
  return limit === null ? null : Math.max(0, limit - sold);
}

// "2 d 03:14:05" o "03:14:05" (lo que falta para que termine).
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${days > 0 ? `${days} d ` : ""}${pad(h)}:${pad(m)}:${pad(s)}`;
}

// Para lectores de pantalla (y el anuncio inicial): "2 días, 3 horas y 14 minutos".
export function countdownWords(ms: number): string {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  const parts = [
    days ? `${days} ${days === 1 ? "día" : "días"}` : "",
    hours ? `${hours} ${hours === 1 ? "hora" : "horas"}` : "",
    minutes || (!days && !hours) ? `${minutes} ${minutes === 1 ? "minuto" : "minutos"}` : "",
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : parts[0];
}

export type FlashSaleInput = {
  name: string;
  discountPercent: number;
  startsAt: Date;
  endsAt: Date;
  unitLimit: number | null;
  productIds: string[];
};

// Valida lo que manda la pantalla. startsAt/endsAt llegan como ISO; una
// oferta que empieza "antes de ahora" empieza ya.
export function parseFlashSaleInput(body: Record<string, unknown>, now: Date): FlashSaleInput {
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new FlashSaleInputError("Ponle un nombre a la oferta.");
  if (name.length > 60) throw new FlashSaleInputError("El nombre de la oferta es muy largo (máximo 60 caracteres).");

  const percent = Number(body.discountPercent);
  if (!Number.isInteger(percent) || percent < MIN_FLASH_PERCENT || percent > MAX_FLASH_PERCENT) {
    throw new FlashSaleInputError(`El descuento debe ser de ${MIN_FLASH_PERCENT}% a ${MAX_FLASH_PERCENT}%.`);
  }

  const startsAtRaw = new Date(String(body.startsAt ?? ""));
  const endsAt = new Date(String(body.endsAt ?? ""));
  if (Number.isNaN(startsAtRaw.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw new FlashSaleInputError("Indica cuándo empieza y cuándo termina.");
  }
  const startsAt = startsAtRaw < now ? now : startsAtRaw;
  if (endsAt <= now) throw new FlashSaleInputError("La oferta debe terminar en el futuro.");
  if (endsAt <= startsAt) throw new FlashSaleInputError("La oferta debe terminar después de empezar.");
  if (endsAt.getTime() - startsAt.getTime() > MAX_FLASH_DAYS * 86400000) {
    throw new FlashSaleInputError(`Una oferta relámpago dura máximo ${MAX_FLASH_DAYS} días.`);
  }

  let unitLimit: number | null = null;
  if (body.unitLimit !== null && body.unitLimit !== undefined && body.unitLimit !== "") {
    const n = Number(body.unitLimit);
    if (!Number.isInteger(n) || n < 1 || n > MAX_FLASH_UNIT_LIMIT) {
      throw new FlashSaleInputError(`Las piezas en oferta deben ser de 1 a ${MAX_FLASH_UNIT_LIMIT}, o déjalo vacío para no tener tope.`);
    }
    unitLimit = n;
  }

  const productIds = Array.isArray(body.productIds)
    ? [...new Set(body.productIds.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];
  if (productIds.length === 0) throw new FlashSaleInputError("Elige al menos un producto.");
  if (productIds.length > MAX_FLASH_PRODUCTS) {
    throw new FlashSaleInputError(`Máximo ${MAX_FLASH_PRODUCTS} productos por oferta.`);
  }

  return { name, discountPercent: percent, startsAt, endsAt, unitLimit, productIds };
}

// Dos ventanas [a, b) se enciman.
export function windowsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}
