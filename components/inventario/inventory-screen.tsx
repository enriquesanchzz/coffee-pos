import Link from "next/link";
import type { Employee } from "@prisma/client";
import { getIngredientCategories, getInventoryOverview, type InventoryOverviewItem } from "@/lib/inventory";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { filterPillClass } from "@/components/layout/module-classes";
import { Chip, ModuleHeader } from "@/components/layout/module-screen";
import { PanelLink, RoutedSplit, UrlSearch } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { matchesSearch } from "@/lib/search";
import { formatQuantity, stockStatusLabel } from "@/lib/stock-status";
import { unitLabel } from "@/lib/utils";
import { InventoryOptionsButton, NewIngredientButton } from "./ingredient-buttons";
import { IngredientPanel } from "./ingredient-panel";

export type InventorySearchParams = { q?: string; ver?: string; insumo?: string };

// "ver": todo, lo que hay que resurtir o una categoría.
const RESTOCK = "resurtir";

export async function InventoryScreen({ employee, params }: { employee: Pick<Employee, "id" | "name">; params: InventorySearchParams }) {
  const [items, categories] = await Promise.all([getInventoryOverview(), getIngredientCategories()]);
  const query = params.q?.trim() ?? "";
  const view = params.ver === RESTOCK || categories.some((c) => c.id === params.ver) ? params.ver! : "";

  const href = ({ q = query, ver = view, insumo = "" }: { q?: string; ver?: string; insumo?: string } = {}) => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (ver) next.set("ver", ver);
    if (insumo) next.set("insumo", insumo);
    return next.size ? `/inventario?${next}` : "/inventario";
  };

  const shown = items.filter(
    (i) =>
      (!view || (view === RESTOCK ? i.isLow : i.categoryId === view)) &&
      (!query || matchesSearch(query, i.name, i.categoryName, i.storageLocation))
  );
  const groups = [
    { title: "Por resurtir", items: shown.filter((i) => i.isLow).sort((a, b) => urgency(a) - urgency(b)) },
    { title: "En orden", items: shown.filter((i) => !i.isLow) },
  ].filter((g) => g.items.length > 0);
  const opened = items.find((i) => i.id === params.insumo) ?? null;
  const selected = opened ?? groups[0]?.items[0] ?? null;
  const usedCategories = categories.filter((c) => items.some((i) => i.categoryId === c.id));
  const emptyCategories = categories.filter((c) => !usedCategories.includes(c));
  const lowCount = items.filter((i) => i.isLow).length;
  const pill = (ver: string, label: string) => (
    <Link key={ver} href={href({ ver })} replace scroll={false} aria-current={ver === view ? "true" : undefined} className={filterPillClass(ver === view)}>
      {label}
    </Link>
  );

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <RoutedSplit
        opened={opened !== null}
        closeHref={href()}
        panelLabel="Insumo"
        panel={
          selected && (
            <IngredientPanel key={selected.id} item={selected} categories={categories} employeeId={employee.id} selfHref={href({ insumo: selected.id })} />
          )
        }
        header={
          <ModuleHeader
            title="Inventario"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <InventoryOptionsButton categories={categories} employeeId={employee.id} />
                <NewIngredientButton categories={categories} categoryId={view && view !== RESTOCK ? view : undefined} employeeId={employee.id} />
              </div>
            }
          >
            <UrlSearch label="Buscar insumo" placeholder="Buscar insumo" value={query} baseHref={href({ q: "" })} />
            <nav aria-label="Filtrar insumos" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
              {pill("", "Todo")}
              {lowCount > 0 && pill(RESTOCK, `Por resurtir · ${lowCount}`)}
              {usedCategories.map((c) => pill(c.id, c.name))}
              {emptyCategories.map((c) => pill(c.id, `${c.name} · 0`))}
            </nav>
          </ModuleHeader>
        }
      >
        {groups.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-base">
            <p>
              {query
                ? `Sin resultados para "${query}".`
                : categories.length === 0
                  ? "Todavía no hay categorías de insumo. Crea una en “Categorías y ajustes”."
                  : "Sin insumos aquí."}
            </p>
            {(query || view) && (
              <Link href="/inventario" className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
                Ver todo
              </Link>
            )}
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.title} aria-label={g.title} className="flex flex-shrink-0 flex-col gap-2 pb-4">
              <h2 className="px-1 text-base font-semibold">{g.title}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
                {g.items.map((item) => (
                  <li key={item.id}>
                    <PanelLink href={href({ insumo: item.id })} selected={item.id === selected?.id}>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base font-medium leading-6">{item.name}</span>
                        <span className="block break-words text-sm text-muted-foreground">
                          {[item.categoryName, item.storageLocation && `📍 ${item.storageLocation}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="flex flex-shrink-0 flex-col items-end gap-1 md:flex-row-reverse md:items-center md:gap-3">
                        <span className="text-base font-semibold tabular-nums">{formatQuantity(item.quantity, unitLabel(item.baseUnit))}</span>
                        {item.isLow && <Chip tone={item.isOut ? "alert" : "honey"}>{stockStatusLabel(item.quantity)}</Chip>}
                      </span>
                    </PanelLink>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </RoutedSplit>
    </AuthenticatedShell>
  );
}

// Negativos primero, luego lo agotado y al final lo que queda poco.
function urgency(item: InventoryOverviewItem) {
  return item.quantity < 0 ? 0 : item.quantity === 0 ? 1 : 2;
}
