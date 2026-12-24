// Kits por componentes (Pet Shop). Un kit es un producto con su propio
// precio, foto y código de barras que no tiene inventario propio: se arma
// con piezas de otros productos (KitComponent) y al venderlo se descuenta
// cada una. Reglas puras, compartidas con la pantalla.

export const KITS_HREF = "/productos/kits";
export const MAX_KIT_COMPONENTS = 10;
export const MAX_COMPONENT_QUANTITY = 20;

export type KitComponentInput = { variantId: string; quantity: number };

// Valida las piezas: de 1 a 20 de cada una, sin repetir, hasta 10 distintas
// y al menos 2 piezas en total (un kit de una sola pieza es el producto).
export function parseKitComponents(raw: unknown): KitComponentInput[] {
  if (!Array.isArray(raw)) throw new Error("Agrega las piezas del kit.");
  const seen = new Set<string>();
  const list: KitComponentInput[] = [];
  for (const item of raw) {
    const variantId = typeof item?.variantId === "string" ? item.variantId : "";
    const quantity = Number(item?.quantity);
    if (!variantId) throw new Error("Hay una pieza sin producto.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_COMPONENT_QUANTITY) {
      throw new Error(`La cantidad de cada pieza va de 1 a ${MAX_COMPONENT_QUANTITY}.`);
    }
    if (seen.has(variantId)) throw new Error("Una pieza está repetida: súmala en una sola línea.");
    seen.add(variantId);
    list.push({ variantId, quantity });
  }
  if (list.length === 0) throw new Error("Agrega las piezas del kit.");
  if (list.length > MAX_KIT_COMPONENTS) throw new Error(`Un kit lleva hasta ${MAX_KIT_COMPONENTS} productos distintos.`);
  if (list.reduce((sum, c) => sum + c.quantity, 0) < 2) throw new Error("Un kit lleva al menos 2 piezas.");
  return list;
}

// Kits que se pueden armar con lo que hay: la pieza que alcance para menos.
export function kitAvailability(components: { quantity: number; available: number }[]): number {
  if (components.length === 0) return 0;
  return Math.max(0, Math.min(...components.map((c) => Math.floor(Math.max(0, c.available) / c.quantity))));
}

// Lo que costaría comprar las piezas por separado y cuánto ahorra el cliente.
export function kitSavings(price: number, components: { quantity: number; price: number }[]) {
  const separate = Math.round(components.reduce((sum, c) => sum + c.quantity * c.price, 0) * 100) / 100;
  const savings = Math.round((separate - price) * 100) / 100;
  return { separate, savings, percent: separate > 0 ? Math.round((savings / separate) * 100) : 0 };
}

// "2 × Collar · Correa".
export function describeKitComponents(components: { quantity: number; label: string }[]) {
  return components.map((c) => (c.quantity > 1 ? `${c.quantity} × ${c.label}` : c.label)).join(" · ");
}

// Demanda de piezas de un carrito o cuenta: los kits se abren en sus
// piezas y se suman a las que se llevan sueltas.
export function pieceDemand(
  lines: { variantId: string; quantity: number }[],
  kits: Map<string, { componentVariantId: string; quantity: number }[]>
): Map<string, number> {
  const demand = new Map<string, number>();
  for (const line of lines) {
    const components = kits.get(line.variantId);
    if (components) {
      for (const c of components) demand.set(c.componentVariantId, (demand.get(c.componentVariantId) ?? 0) + c.quantity * line.quantity);
    } else {
      demand.set(line.variantId, (demand.get(line.variantId) ?? 0) + line.quantity);
    }
  }
  return demand;
}
