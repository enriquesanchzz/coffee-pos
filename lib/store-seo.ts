import type { StoreProduct } from "./online-store";
import { gs1CheckDigit } from "./barcode";
import { availableCategories, categoryHref, isAvailable, minPrice, parseCatalogParams, resolveCategory, subcategoriesIn } from "./store-look";

// Lo que la tienda le dice a Google: cada categoría (y subcategoría) con
// algo disponible es una página propia (/tienda?categoria=…), con su título,
// descripción y dirección canónica. Los demás filtros no: una búsqueda o
// una talla apuntan a su categoría, para no repetir páginas. Módulo puro.
export type CategoryPage = {
  category: string;
  subcategory: string | null;
  // "Juguetes" o "Pelotas".
  name: string;
  href: string;
  fromPrice: number;
};

function toPage(products: StoreProduct[], category: string, subcategory: string | null): CategoryPage {
  const inPage = products.filter((p) => isAvailable(p) && p.category === category && (!subcategory || p.subcategory === subcategory));
  return {
    category,
    subcategory,
    name: subcategory ?? category,
    href: categoryHref(category, subcategory),
    fromPrice: Math.min(...inPage.map(minPrice)),
  };
}

// La categoría de esta dirección, o null (portada, o un link viejo a una
// categoría que ya no tiene nada).
export function categoryPageFor(
  products: StoreProduct[],
  params: Record<string, string | string[] | undefined>
): CategoryPage | null {
  const { category: raw, subcategory: sub } = parseCatalogParams(params).filters;
  const categories = availableCategories(products);
  const category = resolveCategory(raw, categories);
  if (!category || !categories.includes(category)) return null;
  return toPage(products, category, sub && subcategoriesIn(products, category).includes(sub) ? sub : null);
}

// Todas, para el sitemap.
export function categoryPages(products: StoreProduct[]): CategoryPage[] {
  return availableCategories(products).flatMap((c) => [
    toPage(products, c, null),
    ...subcategoriesIn(products, c).map((s) => toPage(products, c, s)),
  ]);
}

// GTIN para Google: solo códigos de fabricante (EAN/UPC con su dígito
// verificador). Los internos (GS1 de circulación restringida: EAN-13 que
// empieza con 02, 04 o 2) no identifican nada fuera de la tienda.
export function gtinOf(barcode: string | null | undefined): string | undefined {
  if (!barcode || !/^\d+$/.test(barcode) || ![8, 12, 13, 14].includes(barcode.length)) return undefined;
  if (gs1CheckDigit(barcode.slice(0, -1)) !== Number(barcode.at(-1))) return undefined;
  if (barcode.length === 13 && /^(02|04|2)/.test(barcode)) return undefined;
  if (barcode.length === 12 && /^[24]/.test(barcode)) return undefined;
  if (barcode.length === 8 && /^[02]/.test(barcode)) return undefined;
  return barcode;
}

// Migas para Google. Sin dominio público (desarrollo) no se publican.
export function breadcrumbJsonLd(origin: string | null, items: { label: string; href: string }[]) {
  if (!origin) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      item: `${origin}${item.href}`,
    })),
  };
}
