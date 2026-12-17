// Negocios que ve el cliente (Configuración → Sitio web → "Negocios
// visibles para los clientes"). Uno apagado (p. ej. la Cafetería antes de
// abrir) no aparece en la tarjeta, el registro ni "Cómo funciona": ni sus
// puntos, ni su regla, ni sus niveles, ni sus cupones. El POS no cambia.
// Módulo puro: lo usan las páginas, lib/loyalty-info.ts y lib/birthdays.ts.

import type { BusinessUnit, LoyaltyProgram } from "@prisma/client";

export const BUSINESS_UNITS: readonly BusinessUnit[] = ["CAFE", "PET_SHOP"];

// Lo guardado → lista limpia y en orden. Vacía o inválida = los dos (nunca
// se deja al cliente sin nada).
export function normalizePublicUnits(units: readonly string[] | null | undefined): BusinessUnit[] {
  const list = BUSINESS_UNITS.filter((u) => units?.includes(u));
  return list.length > 0 ? list : [...BUSINESS_UNITS];
}

export function isUnitVisible(unit: BusinessUnit | null, visible: readonly BusinessUnit[]): boolean {
  return unit === null || visible.includes(unit);
}

// Programa de lealtad visible: el de un negocio solo si ese negocio se ve;
// el global (un solo saldo) siempre.
export function isProgramVisible(program: LoyaltyProgram, visible: readonly BusinessUnit[]): boolean {
  return program === "GLOBAL" || visible.includes(program);
}

// Dónde se da un cupón de cumpleaños: en su negocio si se ve; si no, en el
// otro (p. ej. el del cliente, que es de Cafetería, va a Pet Shop mientras
// la Cafetería está oculta).
export function birthdayCouponUnit(preferred: BusinessUnit, visible: readonly BusinessUnit[]): BusinessUnit {
  if (visible.includes(preferred)) return preferred;
  return visible.find((u) => u !== preferred) ?? preferred;
}
