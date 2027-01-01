import type { ComboListItem, PromotionListItem } from "./promotions";
import { formatCurrency, pluralize } from "./utils";

// Textos de la lista de Promociones: "2 productos por $30.00 · Lunes a
// viernes, 9:00 a 22:00".
const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
// La semana empieza en lunes: "viernes a domingo", no "domingo, viernes y sábado".
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function daysText(daysOfWeek: number[]) {
  const positions = WEEK.map((day, i) => (daysOfWeek.includes(day) ? i : -1)).filter((i) => i >= 0);
  if (positions.length === 0 || positions.length === 7) return "Todos los días";
  const names = positions.map((i) => DAYS[WEEK[i]]);
  const first = positions[0];
  const last = positions[positions.length - 1];
  const text =
    positions.length >= 3 && last - first === positions.length - 1
      ? `${names[0]} a ${names[names.length - 1]}`
      : names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const hour = (time: string) => time.replace(/^0(?=\d:)/, "");

export function scheduleText(p: { daysOfWeek: number[]; startTime: string | null; endTime: string | null }) {
  const hours =
    p.startTime && p.endTime
      ? `${hour(p.startTime)} a ${hour(p.endTime)}`
      : p.startTime
        ? `desde las ${hour(p.startTime)}`
        : p.endTime
          ? `hasta las ${hour(p.endTime)}`
          : "";
  return [daysText(p.daysOfWeek), hours].filter(Boolean).join(", ");
}

export function comboSummary(combo: ComboListItem) {
  const pieces = combo.items.reduce((sum, item) => sum + item.quantity, 0);
  return `${pluralize(pieces, "producto")} por ${formatCurrency(combo.price)} · ${scheduleText(combo)}`;
}

export function promotionSummary(promotion: PromotionListItem) {
  const value = promotion.discountValue ?? 0;
  const what =
    promotion.category === "DOS_POR_UNO"
      ? pluralize(promotion.variants.length, "producto")
      : promotion.discountType === "PORCENTAJE"
        ? `${value}% de descuento`
        : promotion.discountType === "MONTO_FIJO"
          ? `${formatCurrency(value)} de descuento`
          : `Precio final ${formatCurrency(value)}`;
  return `${what} · ${scheduleText(promotion)}`;
}
