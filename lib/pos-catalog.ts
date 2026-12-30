import type { BusinessUnit } from "@prisma/client";
import type { CatalogCategory, CatalogProduct } from "./catalog";

// Reglas del catálogo y la cuenta del POS (rediseño, fase 3). Puras para
// poder probarlas sin navegador (tests/unit/pos-catalog.test.ts).

export type PosCategory = {
  id: string;
  name: string;
  // Propios y de todas sus subcategorías.
  products: CatalogProduct[];
  // Vacío si no tiene subcategorías con productos.
  children: { id: string; name: string; products: CatalogProduct[] }[];
};

// Categorías de nivel 1 en orden alfabético, cada una con sus subcategorías.
// `categories` solo trae las que tienen productos (getCatalog): una categoría
// que solo agrupa llega nada más por el parentId/parentName de sus hijas.
export function groupPosCategories(categories: CatalogCategory[]): PosCategory[] {
  const groups = new Map<string, PosCategory>();
  for (const c of categories) {
    const id = c.parentId ?? c.id;
    let group = groups.get(id);
    if (!group) {
      group = { id, name: (c.parentId ? c.parentName : null) ?? c.name, products: [], children: [] };
      groups.set(id, group);
    }
    group.products.push(...c.products);
    if (c.parentId) group.children.push({ id: c.id, name: c.name, products: c.products });
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

// Vista "Todo": primero los más vendidos (de más a menos) y luego el resto en
// el orden del catálogo.
export function sortByTopSellers(products: CatalogProduct[], topSellerIds: string[]): CatalogProduct[] {
  const rank = new Map(topSellerIds.map((id, i) => [id, i] as const));
  const position = (p: CatalogProduct) => rank.get(p.id) ?? topSellerIds.length;
  return [...products].sort((a, b) => position(a) - position(b));
}

// Líneas de la cuenta separadas por negocio, sin cambiar su orden dentro de
// cada uno. Las guardadas antes de que la línea llevara su negocio (unit
// null) van al final, sin encabezado.
export function groupLinesByUnit<T extends { businessUnit?: BusinessUnit }>(
  lines: T[]
): { unit: BusinessUnit | null; lines: T[] }[] {
  return (["CAFE", "PET_SHOP", null] as const)
    .map((unit) => ({ unit, lines: lines.filter((l) => (l.businessUnit ?? null) === unit) }))
    .filter((g) => g.lines.length > 0);
}
