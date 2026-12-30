"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Pencil, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { CategoryIcon } from "@/components/productos/category-icon-picker";
import { buttonVariants } from "@/components/ui/button";

export type DrilldownCategory = {
  id: string;
  name: string;
  icon: string | null;
  parentId: string | null;
  parentName: string | null;
  // Sin productos (Productos muestra también las categorías vacías para
  // poder editarlas o borrarlas).
  empty?: boolean;
};

type TopEntry =
  | { kind: "standalone"; category: DrilldownCategory }
  // own: la categoría padre también tiene productos propios (Juguetes con
  // sus subcategorías): se muestran debajo de las tarjetas.
  // self: la categoría padre misma, si viene en la lista (para editarla).
  | {
      kind: "parent";
      id: string;
      name: string;
      icon: string | null;
      children: DrilldownCategory[];
      own?: DrilldownCategory;
      self?: DrilldownCategory;
    };

// Agrupa en árbol de 2 niveles — misma idea que buildNavEntries de
// components/pos/catalog-browser.tsx (ahora compartida entre POS y
// Productos, ver Parte A del plan "Productos + POS 2"). Solo se le pasan
// categorías que ya tienen al menos un item — filtrar categorías vacías
// es responsabilidad del caller (mismo criterio que getCatalog() hoy).
function buildTopEntries(categories: DrilldownCategory[]): TopEntry[] {
  const standalones: TopEntry[] = [];
  const parents = new Map<string, Extract<TopEntry, { kind: "parent" }>>();

  for (const category of categories) {
    if (!category.parentId) {
      standalones.push({ kind: "standalone", category });
      continue;
    }
    let group = parents.get(category.parentId);
    if (!group) {
      // El ícono del nivel 1 sale de la categoría padre misma si está en
      // la lista (categoría sin producto propio, solo agrupadora) — si
      // no, se toma prestado del primer hijo para no dejar el nivel 1
      // sin ícono.
      const parentSelf = categories.find((c) => c.id === category.parentId);
      group = {
        kind: "parent",
        id: category.parentId,
        name: category.parentName ?? category.name,
        icon: parentSelf?.icon ?? null,
        children: [],
      };
      parents.set(category.parentId, group);
    }
    group.children.push(category);
  }

  // Una categoría con productos propios y subcategorías sale una sola vez.
  const merged = standalones.filter((entry) => {
    if (entry.kind !== "standalone") return true;
    const group = parents.get(entry.category.id);
    if (!group) return true;
    group.self = entry.category;
    if (!entry.category.empty) group.own = entry.category;
    return false;
  });
  const entries: TopEntry[] = [...merged, ...Array.from(parents.values())];
  entries.sort((a, b) => {
    const nameA = a.kind === "standalone" ? a.category.name : a.name;
    const nameB = b.kind === "standalone" ? b.category.name : b.name;
    return nameA.localeCompare(nameB, "es");
  });
  return entries;
}

// Navegación compartida por POS (/pos) y Productos (/productos):
// categorías de nivel 1 como píldoras con ícono en una barra angosta a
// la izquierda; al elegir una con subcategorías, el área principal
// muestra las subcategorías como tarjetas; al elegir una subcategoría (o
// una categoría sin hijas), el área principal muestra el contenido final
// (`renderLeaf`). Con texto en el buscador, se ignora el nivel actual
// (`renderSearchResults`) — mismo comportamiento que ya existía.
export function CategoryDrilldown({
  categories,
  query,
  onQueryChange,
  searchPlaceholder = "Buscar…",
  // Nombre accesible del buscador (el placeholder es corto para que quepa
  // en celular y tablet).
  searchLabel = "Buscar en todo el menú",
  renderLeaf,
  renderSearchResults,
  onEditCategory,
  navHeader,
  navFooter,
  focusCategoryId,
  topRow,
  onSearchSubmit,
}: {
  categories: DrilldownCategory[];
  query: string;
  onQueryChange: (q: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  renderLeaf: (categoryId: string) => React.ReactNode;
  renderSearchResults: (query: string) => React.ReactNode;
  /** Si se da, cada píldora de nivel 1 gana un botón de editar (solo /productos). */
  onEditCategory?: (category: DrilldownCategory) => void;
  /** Nivel previo a las categorías en la misma columna (Productos: Cafetería / Pet Shop). */
  navHeader?: React.ReactNode;
  /** Después de las categorías, en la misma columna (Productos: "+ Nueva categoría"). */
  navFooter?: React.ReactNode;
  /** Abre esta categoría en cuanto aparezca en la lista (recién creada). */
  focusCategoryId?: string | null;
  /** Fila sobre las categorías/productos, oculta al buscar (POS: "Más vendidos"). */
  topRow?: React.ReactNode;
  /** Enter en el buscador (POS: agrega el único resultado). */
  onSearchSubmit?: (query: string) => void;
}) {
  const topEntries = useMemo(() => buildTopEntries(categories), [categories]);

  const [activeTopId, setActiveTopId] = useState(() => {
    const first = topEntries[0];
    if (!first) return null;
    return first.kind === "standalone" ? first.category.id : first.id;
  });
  const [activeSubId, setActiveSubId] = useState<string | null>(null);

  // Se aplica una sola vez por id: la lista se recalcula en cada render
  // del caller y no debe regresar al usuario a esa categoría cada vez.
  const appliedFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!focusCategoryId || appliedFocus.current === focusCategoryId) return;
    for (const entry of topEntries) {
      if (entry.kind === "standalone" && entry.category.id === focusCategoryId) {
        setActiveTopId(entry.category.id);
        setActiveSubId(null);
      } else if (entry.kind === "parent" && entry.own?.id === focusCategoryId) {
        setActiveTopId(entry.id);
        setActiveSubId(null);
      } else if (entry.kind === "parent" && entry.children.some((c) => c.id === focusCategoryId)) {
        setActiveTopId(entry.id);
        setActiveSubId(focusCategoryId);
      } else continue;
      appliedFocus.current = focusCategoryId;
      return;
    }
  }, [focusCategoryId, topEntries]);

  const activeTop = topEntries.find((e) => (e.kind === "standalone" ? e.category.id : e.id) === activeTopId) ?? null;

  function selectTop(id: string) {
    setActiveTopId(id);
    setActiveSubId(null);
  }

  const trimmedQuery = query.trim();

  return (
    // Debajo de sm (celular, ~500 px) las categorías pasan a una fila con
    // scroll horizontal arriba: en una columna de 144 px nombres como
    // "Accesorios para perro" ocupaban 2–3 líneas.
    <div className="flex h-full flex-col sm:flex-row">
      <nav
        aria-label="Categorías"
        data-testid="categorias-nav"
        className="flex flex-shrink-0 gap-1 overflow-x-auto border-b border-border p-2 sm:w-48 sm:flex-col sm:overflow-y-auto sm:overflow-x-visible sm:border-b-0 sm:p-3"
      >
        {navHeader && (
          <div className="flex flex-shrink-0 gap-1 border-r border-border pr-2 sm:mb-2 sm:flex-col sm:border-b sm:border-r-0 sm:pb-2 sm:pr-0">
            {navHeader}
          </div>
        )}
        {topEntries.map((entry) => {
          const id = entry.kind === "standalone" ? entry.category.id : entry.id;
          const name = entry.kind === "standalone" ? entry.category.name : entry.name;
          const icon = entry.kind === "standalone" ? entry.category.icon : entry.icon;
          const isActive = id === activeTopId && !trimmedQuery;
          return (
            <div key={id} className="group flex flex-shrink-0 items-center gap-1">
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => selectTop(id)}
                className={cn(
                  "flex min-h-11 flex-1 items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-left text-sm font-medium transition-colors sm:whitespace-normal",
                  isActive ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"
                )}
              >
                <CategoryIcon icon={icon} className="h-4 w-4 flex-shrink-0" />
                <span className="min-w-0 break-words leading-snug">{name}</span>
              </button>
              {onEditCategory && (entry.kind === "standalone" || entry.self) && (
                <button
                  type="button"
                  onClick={() => onEditCategory(entry.kind === "standalone" ? entry.category : entry.self!)}
                  // Siempre presente: en touch y con teclado no hay hover
                  // (E10). Con mouse se atenúa hasta pasar por encima.
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
                  title="Editar categoría"
                  aria-label={`Editar categoría ${name}`}
                >
                  <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {navFooter && <div className="flex flex-shrink-0 sm:mt-1">{navFooter}</div>}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-2 sm:gap-4 sm:p-4">
        <div className="relative max-w-sm flex-shrink-0">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            // El POS escucha aquí el lector de código de barras
            // (components/pos/use-barcode-scanner.ts).
            data-scan-target="catalog"
            onKeyDown={(e) => {
              if (e.key === "Enter" && onSearchSubmit && trimmedQuery) {
                e.preventDefault();
                onSearchSubmit(trimmedQuery);
              } else if (e.key === "Escape" && query) {
                // Esc limpia la búsqueda antes de cerrar cualquier otra cosa.
                e.preventDefault();
                e.stopPropagation();
                onQueryChange("");
              }
            }}
            className="h-11 rounded-full pl-9"
          />
        </div>

        {topRow && !trimmedQuery && <div className="flex-shrink-0">{topRow}</div>}

        <div className="flex-1 overflow-y-auto">
          {trimmedQuery ? (
            renderSearchResults(trimmedQuery)
          ) : !activeTop ? (
            <p className="text-sm text-muted-foreground">No hay categorías todavía.</p>
          ) : activeTop.kind === "parent" && activeSubId === null ? (
            <div className="flex flex-col gap-4">
            <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3 pr-1 sm:gap-4">
              {activeTop.children.map((child) => (
                <div key={child.id} className="relative">
                <Card
                  className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl p-4 text-center transition-shadow hover:shadow-md"
                  onClick={() => setActiveSubId(child.id)}
                >
                  {child.icon ? (
                    <CategoryIcon icon={child.icon} className="h-8 w-8 text-muted-foreground" />
                  ) : (
                    // Sin ícono: inicial, para que todas las tarjetas tengan
                    // el mismo peso visual (E7).
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground"
                    >
                      {child.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <p className="text-sm font-medium leading-tight">{child.name}</p>
                  {child.empty && <p className="text-xs text-muted-foreground">Sin productos</p>}
                </Card>
                {onEditCategory && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditCategory(child);
                    }}
                    className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded text-muted-foreground hover:bg-muted"
                    title="Editar subcategoría"
                    aria-label={`Editar subcategoría ${child.name}`}
                  >
                    <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}
                </div>
              ))}
            </div>
            {activeTop.own && (
              <section aria-label={`Productos de ${activeTop.name}`} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-muted-foreground">Sin subcategoría</h3>
                {renderLeaf(activeTop.own.id)}
              </section>
            )}
            </div>
          ) : (
            <div className="flex h-full flex-col gap-3">
              {activeTop.kind === "parent" && (
                // Regresa a las subcategorías de la categoría padre: lleva su
                // nombre ("← Café y Espresso"), no un genérico "Subcategorías".
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSubId(null)}
                    aria-label={`Volver a ${activeTop.name}`}
                    data-testid="volver-subcategorias"
                    className={buttonVariants({ variant: "outline", className: "w-fit" })}
                  >
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    {activeTop.name}
                  </button>
                  <span className="text-sm font-semibold">
                    {activeTop.children.find((c) => c.id === activeSubId)?.name}
                  </span>
                </div>
              )}
              <div className="flex-1 overflow-y-auto">
                {renderLeaf(activeTop.kind === "parent" ? activeSubId! : activeTop.category.id)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
