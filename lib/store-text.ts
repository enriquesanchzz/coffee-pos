// Textos de las páginas públicas (tienda, tarjeta, aviso, términos) que
// usan tanto el servidor como el navegador. Sin "server-only".
import { deliveryFeeSummary } from "./delivery-zones-shared";
import { formatStorePrice, toWhatsAppNumber } from "./utils";

export function onlyLeftLabel(available: number): string {
  return available === 1 ? "Solo queda 1." : `Solo quedan ${available}.`;
}

// Link a Google Maps con el domicilio (recoger en tienda, pie de página).
export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// Domicilio en mayúsculas sostenidas ("AV JUAREZ 10") a tipo título.
// Si ya trae minúsculas se respeta tal cual.
export function displayAddress(address: string): string {
  if (address !== address.toUpperCase()) return address;
  const small = new Set(["de", "del", "la", "las", "los", "y", "en"]);
  return address
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
}

// Descripciones pegadas sin saltos de línea: "…de juego.Cuidado dental: …"
// → un párrafo por punto. Detecta "punto pegado a una mayúscula" y los
// encabezados "Algo:" que quedaron unidos; respeta los saltos que sí hay.
export function descriptionBlocks(text: string): { heading: string | null; body: string }[] {
  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/([.!?…)])(?=[A-ZÁÉÍÓÚÑ¡¿])/g, "$1\n")
    .replace(/[ \t]{2,}(?=[A-ZÁÉÍÓÚÑ¡¿][^.\n:]{1,40}:)/g, "\n");
  return normalized
    .split(/\n+/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean)
    .map((line) => {
      const m = /^([A-ZÁÉÍÓÚÑ¡¿][^.:\n]{1,40}):\s*(.*)$/.exec(line);
      return m ? { heading: m[1], body: m[2] } : { heading: null, body: line };
    });
}

// Meta descripción (Google, WhatsApp, Facebook) de una ficha: primeras
// ~155 letras de la descripción, o el nombre y precio.
export function metaDescription(text: string | null, fallback: string): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (!flat) return fallback;
  if (flat.length <= 155) return flat;
  return `${flat.slice(0, 152).replace(/\s+\S*$/, "")}…`;
}

// ── Regla 0: textos del negocio armados desde la configuración ──────────
// Nada de domicilios, horarios, formas de entrega o de pago escritos a mano
// en componentes, metadatos o textos legales (auditoría 15/12/2026).

type AddressSettings = { publicFullAddress: string | null; address: string | null; publicCity: string | null };

// Domicilio con ciudad: "Av. Juárez 10, Ciudad Ejemplo". Si el
// domicilio completo ya trae la ciudad, no se repite.
export function publicAddress(s: AddressSettings): string | null {
  const base = s.publicFullAddress ?? s.address;
  if (!base) return null;
  const pretty = displayAddress(base);
  const city = s.publicCity?.trim();
  if (!city || pretty.toLowerCase().includes(city.toLowerCase())) return pretty;
  return `${pretty}, ${city}`;
}

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

// [1,2,3,4,5,6] → "Lunes a sábado"; [1,3,5] → "Lunes, miércoles y viernes";
// [0..6] → "Todos los días". La semana empieza en lunes.
export function formatDays(days: number[]): string {
  const set = new Set(days.filter((d) => d >= 0 && d <= 6));
  if (set.size === 7) return "Todos los días";
  const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d));
  const runs: number[][] = [];
  for (const d of order) {
    const last = runs[runs.length - 1];
    const prev = last?.[last.length - 1];
    if (last && prev !== undefined && (prev + 1) % 7 === d && !(prev === 0)) last.push(d);
    else runs.push([d]);
  }
  // Tres o más seguidos: "lunes a sábado"; si no, cada día por separado.
  const parts = runs.flatMap((r) => (r.length >= 3 ? [`${DAY_NAMES[r[0]]} a ${DAY_NAMES[r[r.length - 1]]}`] : r.map((d) => DAY_NAMES[d])));
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}` : parts[0] ?? "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "09:00" → "9:00".
const shortTime = (t: string) => t.replace(/^0(\d)/, "$1");

type HoursSettings = {
  publicHoursDays: number[];
  publicHoursOpen: string | null;
  publicHoursClose: string | null;
  publicHours: string | null;
};

// "Lunes a sábado · 9:00 a 21:00". Sin horario estructurado, el texto libre.
export function openingHours(s: HoursSettings): string | null {
  if (s.publicHoursDays.length > 0 && s.publicHoursOpen && s.publicHoursClose) {
    return `${formatDays(s.publicHoursDays)} · ${shortTime(s.publicHoursOpen)} a ${shortTime(s.publicHoursClose)}`;
  }
  return s.publicHours;
}

type FulfillmentSettings = { storePickupEnabled: boolean; storeDeliveryEnabled: boolean };

// Frase para metadatos: solo menciona las formas de entrega encendidas.
export function fulfillmentPhrase(s: FulfillmentSettings): string {
  if (s.storePickupEnabled && s.storeDeliveryEnabled) return "Pide en línea y recoge en tienda o te lo llevamos.";
  if (s.storeDeliveryEnabled) return "Pide en línea y te lo llevamos a domicilio.";
  if (s.storePickupEnabled) return "Pide en línea y recoge en tienda.";
  return "Pide en línea.";
}

// "al recibir" / "al recoger" / "al recoger o al recibir".
export function payMomentPhrase(s: FulfillmentSettings): string {
  if (s.storePickupEnabled && s.storeDeliveryEnabled) return "al recoger o al recibir";
  return s.storePickupEnabled ? "al recoger" : "al recibir";
}

// Con pago en línea: "en línea o al recibir" / "en línea, al recoger o al recibir".
export function payOptionsPhrase(s: FulfillmentSettings, onlinePayment: boolean): string {
  if (!onlinePayment) return payMomentPhrase(s);
  return `en línea${s.storePickupEnabled && s.storeDeliveryEnabled ? "," : " o"} ${payMomentPhrase(s)}`;
}

// Los tres datos con ícono de la portada. Sin envío a domicilio, dice que se
// recoge en tienda (solo si está encendido).
export type StoreFact = { kind: "pago" | "entrega" | "cambios"; text: string };

export function storeFacts(
  s: FulfillmentSettings & { deliveryZones: { fee: number }[]; storeReturnDays: number },
  onlinePayment: boolean
): StoreFact[] {
  const facts: StoreFact[] = [{ kind: "pago", text: `Pagas ${payOptionsPhrase(s, onlinePayment)}` }];
  if (s.storeDeliveryEnabled && s.deliveryZones.length > 0) {
    const { fee, varies } = deliveryFeeSummary(s.deliveryZones);
    const price = formatStorePrice(fee);
    facts.push({
      kind: "entrega",
      text: varies ? `Envío desde ${price}` : fee === 0 ? "Envío gratis" : `A tu casa por ${price}`,
    });
  } else if (s.storePickupEnabled) facts.push({ kind: "entrega", text: "Recoge en tienda" });
  const days = s.storeReturnDays;
  facts.push({
    kind: "cambios",
    text: days <= 0 ? "Cambios el mismo día" : days === 1 ? "1 día para cambiarlo" : `${days} días para cambiarlo`,
  });
  return facts;
}

// Cambios en la ficha del producto: lo mismo que dicen los Términos
// (app/terminos), en una línea.
export function returnsPhrase(days: number, secondHand: boolean, s: FulfillmentSettings): string {
  if (secondHand) return `Segunda mano: no tiene cambios ni devoluciones. Revísala ${payMomentPhrase(s)}.`;
  const when = days <= 0 ? "el mismo día" : days === 1 ? "dentro de 1 día" : `dentro de ${days} días`;
  return `Cambios ${when}, sin uso y en su empaque original.`;
}

// WhatsApp de la tienda con la pregunta por un producto ya escrita.
export function productQuestionHref(phone: string | null, name: string, url: string | undefined): string | null {
  const digits = phone ? toWhatsAppNumber(phone) : null;
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola, tengo una pregunta sobre ${name}${url ? `: ${url}` : "."}`)}`;
}

// WhatsApp del negocio para el cliente (pie y página de registro).
export function contactWhatsApp(s: { whatsappPhone: string | null; phone: string | null }): { digits: string; label: string } | null {
  const source = s.whatsappPhone ?? s.phone;
  const digits = source ? toWhatsAppNumber(source) : null;
  return source && digits ? { digits, label: displayPhone(source) } : null;
}

const PAYMENT_WORDS: Record<string, string> = { EFECTIVO: "efectivo", TARJETA: "tarjeta", TRANSFERENCIA: "transferencia" };

// ["EFECTIVO","TARJETA","TRANSFERENCIA"] → "efectivo, tarjeta o transferencia".
export function paymentMethodsPhrase(methods: string[]): string {
  const words = methods.map((m) => PAYMENT_WORDS[m] ?? m.toLowerCase());
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} o ${words[words.length - 1]}`;
}

// Los cuatro datos de arriba de Términos: cambios, envío, pago y cancelación.
export function termsFacts(
  s: FulfillmentSettings & { deliveryZones: { fee: number; freeFrom: number | null }[]; storeReturnDays: number },
  onlinePayment: boolean
): { big: string; small: string }[] {
  const days = s.storeReturnDays;
  const facts = [days <= 0 ? { big: "Mismo día", small: "para cambiarlo" } : { big: `${days} ${days === 1 ? "día" : "días"}`, small: "para cambiarlo" }];
  if (s.storeDeliveryEnabled && s.deliveryZones.length > 0) {
    const { fee, varies } = deliveryFeeSummary(s.deliveryZones);
    const [zone] = s.deliveryZones;
    if (varies) facts.push({ big: `Desde ${formatStorePrice(fee)}`, small: "de envío, según tu zona" });
    else if (fee === 0) facts.push({ big: "Gratis", small: "el envío a tu casa" });
    else {
      const free = s.deliveryZones.length === 1 && zone.freeFrom !== null ? `. Gratis desde ${formatStorePrice(zone.freeFrom)}` : "";
      facts.push({ big: formatStorePrice(fee), small: `de envío${free}` });
    }
  } else if (s.storePickupEnabled) facts.push({ big: "Recoges", small: "en la tienda" });
  facts.push(
    onlinePayment
      ? { big: "Tú eliges", small: `pagas ${payOptionsPhrase(s, true)}` }
      : { big: "$0", small: s.storeDeliveryEnabled ? "hasta que lo recibes" : "hasta que lo recoges" }
  );
  facts.push({ big: "Cancela", small: "sin costo antes de recibir" });
  return facts;
}

// "3331112222" → "333 111 2222" (10 dígitos de México); otro largo, tal cual.
export function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("52") ? digits.slice(2) : digits;
  return local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : phone;
}
