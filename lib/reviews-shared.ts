// Encuesta después de la entrega y opiniones de la tienda (lib/reviews.ts):
// reglas sin base de datos, para el servidor, el navegador y las pruebas.

export const OPINIONES_HREF = "/clientes/opiniones";
// Se puede contestar hasta estos días después de entregado.
export const SURVEY_WINDOW_DAYS = 60;
// El WhatsApp con la encuesta sale este tiempo después de entregar…
export const SURVEY_DELAY_HOURS = 20;
// …y solo para pedidos entregados en los últimos días (no se manda a pedidos viejos).
export const SURVEY_SEND_MAX_DAYS = 7;
// Calificación que pide seguimiento.
export const LOW_RATING = 3;
export const COMMENT_MAX = 500;

export const RATING_LABELS = ["", "Muy mal", "Mal", "Regular", "Bien", "Excelente"] as const;

export type SurveyInput = {
  rating: number;
  comment: string | null;
  products: { productId: string; rating: number; comment: string | null }[];
};

export class SurveyInputError extends Error {}

function rating(v: unknown) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

function comment(v: unknown) {
  if (typeof v !== "string") return null;
  const text = v.replace(/\s+/g, " ").trim();
  if (text.length > COMMENT_MAX) throw new SurveyInputError(`El comentario puede tener hasta ${COMMENT_MAX} letras.`);
  return text || null;
}

// Valida lo que manda el navegador. Los productos sin estrellas se ignoran;
// solo se aceptan los del pedido.
export function parseSurveyInput(body: Record<string, unknown>, orderProductIds: string[]): SurveyInput {
  const r = rating(body.rating);
  if (!r) throw new SurveyInputError("Elige de 1 a 5 estrellas para tu pedido.");
  const allowed = new Set(orderProductIds);
  const seen = new Set<string>();
  const products: SurveyInput["products"] = [];
  for (const raw of Array.isArray(body.products) ? body.products.slice(0, 50) : []) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const productId = typeof p.productId === "string" ? p.productId : "";
    const pr = rating(p.rating);
    if (!allowed.has(productId) || seen.has(productId) || !pr) continue;
    seen.add(productId);
    products.push({ productId, rating: pr, comment: comment(p.comment) });
  }
  return { rating: r, comment: comment(body.comment), products };
}

// "Ana García López" → "Ana G."
export function reviewAuthorName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Cliente";
  const first = parts[0][0].toUpperCase() + parts[0].slice(1).toLowerCase();
  return parts[1] ? `${first} ${parts[1][0].toUpperCase()}.` : first;
}

// Solo estrellas: se publica sola. Con comentario: la revisa Administración.
export function initialReviewStatus(comment: string | null): "PUBLICADA" | "PENDIENTE" {
  return comment ? "PENDIENTE" : "PUBLICADA";
}

export function ratingSummary(ratings: number[]) {
  const count = ratings.length;
  const average = count ? Math.round((ratings.reduce((a, b) => a + b, 0) / count) * 10) / 10 : null;
  const byStar = [5, 4, 3, 2, 1].map((star) => ({ star, count: ratings.filter((r) => r === star).length }));
  return { count, average, byStar };
}

export function starsText(value: number) {
  return `${value.toLocaleString("es-MX", { maximumFractionDigits: 1 })} de 5 estrellas`;
}
