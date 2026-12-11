import type { VariantTemperature } from "@prisma/client";
import { normalizeSearch } from "./search";

// Nombre de una variante para el carrito, el ticket y las cuentas, con la
// temperatura (auditoría dic 2026: la línea decía solo "Latte · Grande" y
// en barra no se sabía si era caliente o frío). Si el nombre ya la trae
// ("Chico Caliente") no se repite.
export const TEMPERATURE_LABELS: Record<VariantTemperature, string> = {
  CALIENTE: "Caliente",
  FRIO: "Frío",
  FRAPPE: "Frappé",
};

export function variantLabel(name: string, temperature: VariantTemperature | null | undefined): string {
  if (!temperature) return name;
  const label = TEMPERATURE_LABELS[temperature];
  if (normalizeSearch(name).includes(normalizeSearch(label))) return name;
  return name ? `${name} · ${label}` : label;
}
