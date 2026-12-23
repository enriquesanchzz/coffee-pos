// "Avísame cuando llegue": partes puras (pruebas en tests/unit/avisame.test.ts).

// Avisos automáticos solo en horas razonables, hora del negocio.
export const STOCK_ALERT_FIRST_HOUR = 9;
export const STOCK_ALERT_LAST_HOUR = 20; // a partir de las 8 p. m. espera al día siguiente
// Avisos esperando por teléfono (contra llenado masivo).
export const MAX_PENDING_PER_PHONE = 10;
// Por corrida del envío automático (cada minuto).
export const STOCK_ALERT_BATCH = 25;

export function withinStockAlertHours(hour: number) {
  return hour >= STOCK_ALERT_FIRST_HOUR && hour < STOCK_ALERT_LAST_HOUR;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name.trim();

// Mismo texto que la plantilla aviso_existencia (lib/whatsapp-templates.ts),
// para el link manual de wa.me.
export function stockAlertMessage(input: { name: string; label: string; siteName: string; url: string | null }) {
  const where = input.url ? `Puedes pedirlo aquí: ${input.url}` : "Puedes pedirlo en nuestra tienda en línea.";
  return `Hola ${firstName(input.name)}, ya tenemos ${input.label} en ${input.siteName}, como nos pediste que te avisáramos. ${where}`;
}

export type StockAlertCleanInput = { variantId: string; name: string; consent: boolean; honeypot: boolean };

// Valida lo que llega de la tienda (el teléfono se valida aparte con
// normalizePhoneMx). Lanza Error con el mensaje para el cliente.
export function cleanStockAlertInput(raw: Record<string, unknown>): StockAlertCleanInput {
  const variantId = typeof raw.variantId === "string" ? raw.variantId.trim() : "";
  if (!variantId || variantId.length > 64) throw new Error("Elige la opción que quieres.");
  const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2) throw new Error("Escribe tu nombre.");
  if (name.length > 60) throw new Error("Tu nombre es demasiado largo.");
  const consent = raw.consent === true;
  if (!consent) throw new Error("Acepta que te escribamos por WhatsApp para avisarte.");
  const honeypot = typeof raw.website === "string" && raw.website.trim() !== "";
  return { variantId, name, consent, honeypot };
}

// Resultados: de los avisados, cuántos compraron esa opción (en línea o en
// caja) en los días siguientes, y cuánto (de esa opción).
export const STOCK_ALERT_RESULT_DAYS = 14;
export const STOCK_ALERT_PERIOD_DAYS = 90;

export type NotifiedAlert = { variantId: string; phone: string; customerId: string | null; notifiedAt: Date };
export type VariantPurchase = { key: string; variantId: string; phone: string | null; customerId: string | null; at: Date; amount: number };

export function summarizeStockAlertResults(alerts: NotifiedAlert[], purchases: VariantPurchase[], windowDays = STOCK_ALERT_RESULT_DAYS) {
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const counted = new Set<string>();
  let bought = 0;
  let revenue = 0;
  for (const a of alerts) {
    const from = a.notifiedAt.getTime();
    const matches = purchases.filter(
      (p) =>
        p.variantId === a.variantId &&
        ((p.phone && p.phone === a.phone) || (p.customerId && p.customerId === a.customerId)) &&
        p.at.getTime() >= from &&
        p.at.getTime() <= from + windowMs
    );
    if (matches.length === 0) continue;
    bought += 1;
    for (const m of matches) {
      if (counted.has(m.key)) continue;
      counted.add(m.key);
      revenue += m.amount;
    }
  }
  const notified = alerts.length;
  return { notified, bought, rate: notified ? Math.round((bought / notified) * 100) : 0, revenue: Math.round(revenue * 100) / 100 };
}
