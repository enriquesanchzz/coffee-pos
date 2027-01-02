"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, MoreHorizontal, Plus } from "lucide-react";
import { fetchVariantRecipeDetail as fetchVariantRecipeDetailAction } from "@/actions/recipes";
import { filterPillClass, roundButtonClass, sectionContentClass } from "@/components/layout/module-classes";
import { ModuleHeader } from "@/components/layout/module-screen";
import { SearchField } from "@/components/layout/search-field";
import { useUrlFilters } from "@/components/layout/use-url-filters";
import { Button, buttonVariants } from "@/components/ui/button";
import { withActionErrors } from "@/lib/action-result";
import { BULK_PRICES_HREF } from "@/lib/bulk-prices-shared";
import { CATALOG_QUALITY_HREF } from "@/lib/catalog-quality-shared";
import { categoryPills } from "@/lib/category-pills";
import { brandList } from "@/lib/product-brand";
import type {
  ComposedRecipeOption,
  IngredientCategoryOption,
  IngredientOption,
  ProductBasicInfo,
  ProductCategoryOption,
  RecipeOverviewProduct,
  VariantRecipeDetail,
} from "@/lib/recipes";
import { matchesSearch } from "@/lib/search";
import { cn } from "@/lib/utils";
import { AddVariantForm } from "./add-variant-form";
import { EditCategoryDialog } from "./edit-category-dialog";
import { EditRecipeForm } from "./edit-recipe-form";
import { LabelsDialog } from "./labels-dialog";
import { NewProductForm } from "./new-product-form";
import { PetProductTools } from "./pet-product-tools";
import { PetVariantPanel } from "./pet-variant-panel";
import { ProductCard } from "./product-card";
import { ProductCategoryCard } from "./product-category-card";
import { ProductDangerZone } from "./product-danger-zone";
import { CategoriesDialog, ProductsMenu } from "./products-menu";
import { PromoPriceCard } from "./promo-price-card";
import { VariantPropertiesCard } from "./variant-properties-card";
import { VariantsTable } from "./variants-table";
import { WholesalePriceCard } from "./wholesale-price-card";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const fetchVariantRecipeDetail = withActionErrors(fetchVariantRecipeDetailAction);

// Lo que se ve de un producto abierto.
type ProductView = "product-variants" | "add-variant" | "edit-variant";
type OpenDialog = { kind: "menu" | "labels" | "new-category" | "categories" } | { kind: "edit-category"; category: ProductCategoryOption } | null;

// Cambiar la dirección mientras corre una acción (el contador de pedidos
// pregunta cada pocos segundos) hace que Next vuelva a pedir la página. Un
// producto que llega igual conserva su objeto: sus tarjetas se reinician
// cuando cambia y se perdería lo que se está escribiendo.
function useUnchangedProducts(products: RecipeOverviewProduct[]) {
  const seen = useRef(new Map<string, { json: string; product: RecipeOverviewProduct }>());
  return useMemo(
    () =>
      products.map((product) => {
        const json = JSON.stringify(product);
        const before = seen.current.get(product.id);
        if (before?.json === json) return before.product;
        seen.current.set(product.id, { json, product });
        return product;
      }),
    [products]
  );
}

// Vista única de /productos: todos los productos con sus filtros y, al tocar
// uno, su ficha. El abierto va en la dirección (?producto=…), así que "Atrás"
// regresa a la lista; crear un producto o editar una variante es un panel de
// esta misma vista.
export function ProductosWorkspace({
  products: loadedProducts,
  categories,
  ingredientOptions,
  targetFoodCostPercent,
  suppliers,
  employeeId,
  quality,
}: {
  // Pendientes de Calidad del catálogo (lib/catalog-quality.ts), en productos.
  quality: { missingData: number; total: number };
  products: RecipeOverviewProduct[];
  categories: ProductCategoryOption[];
  ingredientOptions: {
    ingredients: IngredientOption[];
    composedRecipes: ComposedRecipeOption[];
    categories: IngredientCategoryOption[];
  };
  targetFoodCostPercent: number;
  suppliers: { id: string; name: string }[];
  employeeId: string;
}) {
  const products = useUnchangedProducts(loadedProducts);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const productId = searchParams?.get("producto") ?? null;
  const selectedProduct = products.find((p) => p.id === productId) ?? null;

  const [filters, setFilters] = useUrlFilters({ q: "", categoria: "", inactivos: "" });
  // null: no se está creando; categoryId, la que ya viene elegida.
  const [creating, setCreating] = useState<{ categoryId: string | null } | null>(null);
  const [productView, setProductView] = useState<ProductView>("product-variants");
  useEffect(() => setProductView("product-variants"), [productId]);
  const mainView = creating ? "new-product" : selectedProduct ? productView : "browse";

  const [editingDetail, setEditingDetail] = useState<VariantRecipeDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [ingredients] = useState(ingredientOptions.ingredients);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [, startTransition] = useTransition();
  const brands = useMemo(() => brandList(products.map((p) => p.brand)), [products]);

  // Los inactivos se ocultan para no ensuciar la lista (QA-027).
  const showInactive = filters.inactivos === "1";
  const visible = showInactive ? products : products.filter((p) => p.isActive);
  const counts = new Map<string, number>();
  for (const p of visible) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  const pills = categoryPills(categories, counts, filters.categoria);
  const query = filters.q.trim();
  const shown = visible.filter((p) => (!pills.ids || pills.ids.has(p.categoryId)) && (!query || matchesSearch(query, p.name)));

  // Al regresar de un producto la lista queda donde estaba.
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  useEffect(() => {
    if (mainView === "browse" && listRef.current) listRef.current.scrollTop = listScroll.current;
  }, [mainView]);

  function productHref(id: string | null) {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set("producto", id);
    else params.delete("producto");
    return params.size ? `${pathname}?${params}` : pathname!;
  }

  // Se abrió desde la lista: "Volver" es lo mismo que "Atrás".
  const pushed = useRef(false);
  function openProduct(id: string) {
    listScroll.current = listRef.current?.scrollTop ?? 0;
    pushed.current = true;
    window.history.pushState(null, "", productHref(id));
  }
  function closeProduct() {
    pushed.current = false;
    window.history.replaceState(null, "", productHref(null));
  }
  function backToBrowse() {
    if (!pushed.current) return closeProduct();
    pushed.current = false;
    window.history.back();
  }

  function backToVariants() {
    setProductView("product-variants");
    setEditingDetail(null);
  }

  function openVariant(variantId: string) {
    setProductView("edit-variant");
    setEditingDetail(null);
    setDetailError(null);
    setIsLoadingDetail(true);
    startTransition(async () => {
      try {
        setEditingDetail(await fetchVariantRecipeDetail(variantId));
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : "No se pudo cargar la variante.");
      } finally {
        setIsLoadingDetail(false);
      }
    });
  }

  function handleSaved(newProductId?: string) {
    if (newProductId) openProduct(newProductId);
    setCreating(null);
    backToVariants();
    router.refresh();
  }

  const category = pills.current;
  const emptyCategory = category && !products.some((p) => p.categoryId === category.id) ? category : null;

  return (
    <div className="flex h-full flex-col">
      {mainView === "browse" && (
        <>
          <ModuleHeader
            title="Productos"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Link href={BULK_PRICES_HREF} className={buttonVariants({ variant: "outline", className: "min-h-11 bg-card max-md:hidden" })}>
                  Cambiar precios
                </Link>
                <Button variant="outline" aria-label="Más opciones" className="min-h-11 bg-card max-md:w-11 max-md:px-0" onClick={() => setDialog({ kind: "menu" })}>
                  <MoreHorizontal className="h-5 w-5 md:hidden" aria-hidden="true" />
                  <span className="max-md:hidden">Más opciones</span>
                </Button>
                <Button aria-label="+ Nuevo producto" className="min-h-11" onClick={() => setCreating({ categoryId: null })}>
                  <span>
                    + Nuevo<span className="max-md:hidden"> producto</span>
                  </span>
                </Button>
              </div>
            }
          >
            <SearchField label="Buscar producto" placeholder="Buscar producto" value={filters.q} onChange={(q) => setFilters({ q })} />
            {pills.rows.map((row, i) => (
              <nav key={row.label} aria-label={row.label} className="-mx-4 flex flex-shrink-0 gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
                {i === 0 && (
                  <button type="button" aria-pressed={!row.active} onClick={() => setFilters({ categoria: "" })} className={filterPillClass(!row.active)}>
                    Todos
                  </button>
                )}
                {row.pills.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={p.id === row.active}
                    onClick={() => setFilters({ categoria: p.id })}
                    className={filterPillClass(p.id === row.active)}
                  >
                    {p.name}
                    {p.empty && <span className="whitespace-pre"> · 0</span>}
                  </button>
                ))}
                {i === 0 && showInactive && (
                  <button type="button" aria-pressed="true" onClick={() => setFilters({ inactivos: "" })} className={filterPillClass(true)}>
                    Con inactivos
                  </button>
                )}
              </nav>
            ))}
          </ModuleHeader>

          <div
            ref={listRef}
            tabIndex={0}
            role="region"
            aria-label="Lista de productos"
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:px-6"
          >
            {quality.total > 0 && (
              <div data-testid="aviso-calidad" className="flex flex-shrink-0 items-center justify-between gap-3 rounded-2xl bg-warning-muted px-4 py-2">
                <p className="min-w-0 text-base">{qualityNotice(quality)}</p>
                <Link href={CATALOG_QUALITY_HREF} className={buttonVariants({ variant: "outline", className: "min-h-11 flex-shrink-0 border-primary bg-card dark:border-foreground" })}>
                  Revisar
                </Link>
              </div>
            )}
            {shown.length > 0 ? (
              <div className="grid auto-rows-min grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                {shown.map((product, i) => (
                  <ProductCard key={product.id} product={product} index={i} onSelect={(p) => openProduct(p.id)} />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-base">
                <p>{query ? `Sin resultados para "${query}".` : category ? "Sin productos en esta categoría." : "Todavía no hay productos."}</p>
                {query && filters.categoria && (
                  <Button variant="outline" className="min-h-11" onClick={() => setFilters({ categoria: "" })}>
                    Buscar en todos
                  </Button>
                )}
                {!showInactive && products.length > visible.length && (
                  <Button variant="outline" className="min-h-11" onClick={() => setFilters({ inactivos: "1" })}>
                    Mostrar inactivos
                  </Button>
                )}
                {!query && emptyCategory && (
                  <Button variant="outline" className="min-h-11" onClick={() => setCreating({ categoryId: emptyCategory.id })}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Agregar producto en {emptyCategory.name}
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {mainView === "new-product" && (
        <div className="h-full overflow-y-auto">
          <NewProductForm
            categories={categories}
            initialCategoryId={creating?.categoryId ?? null}
            ingredientOptions={{
              ingredients,
              composedRecipes: ingredientOptions.composedRecipes,
              categories: ingredientOptions.categories,
            }}
            employeeId={employeeId}
            targetFoodCostPercent={targetFoodCostPercent}
            suppliers={suppliers}
            brands={brands}
            onSaved={(id) => handleSaved(id)}
            onCancel={() => setCreating(null)}
          />
        </div>
      )}

      {selectedProduct && mainView === "product-variants" && (
        <div className="h-full overflow-y-auto">
          <div className={cn(sectionContentClass, "mx-auto w-full max-w-5xl pt-4")}>
            <div className="flex items-center gap-3">
              <button type="button" onClick={backToBrowse} aria-label="Volver a Productos" className={roundButtonClass}>
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="break-words text-2xl font-semibold leading-8">{selectedProduct.name}</h1>
                {/* Sin el subtítulo cuando repite el nombre ("Latte / Latte", E8). */}
                {selectedProduct.categoryName.trim().toLowerCase() !== selectedProduct.name.trim().toLowerCase() && (
                  <p className="text-base text-muted-foreground">{selectedProduct.categoryName}</p>
                )}
              </div>
            </div>

            <ProductCategoryCard product={selectedProduct} categories={categories} employeeId={employeeId} />

            {selectedProduct.businessUnit === "PET_SHOP" && selectedProduct.type === "REVENTA_DIRECTA" && (
              <PetProductTools
                product={selectedProduct}
                employeeId={employeeId}
                brands={brands}
                complementOptions={products
                  .filter((p) => p.businessUnit === "PET_SHOP" && p.isActive && p.showOnline && p.id !== selectedProduct.id)
                  .map((p) => ({ id: p.id, name: p.name, categoryName: p.categoryName }))}
              />
            )}

            <VariantsTable
              product={selectedProduct}
              employeeId={employeeId}
              onOpenVariant={openVariant}
              onAddVariant={() => {
                setProductView("add-variant");
                setEditingDetail(null);
              }}
            />

            {selectedProduct.type === "REVENTA_DIRECTA" && (
              <VariantPropertiesCard product={selectedProduct} employeeId={employeeId} />
            )}

            <ProductDangerZone
              product={selectedProduct}
              employeeId={employeeId}
              onDeleted={() => {
                closeProduct();
                router.refresh();
              }}
            />
          </div>
        </div>
      )}

      {selectedProduct && (mainView === "add-variant" || mainView === "edit-variant") && (
        <div className="h-full overflow-y-auto">
          <div className={cn(sectionContentClass, "mx-auto w-full max-w-3xl pt-4")}>
            <button
              type="button"
              onClick={backToVariants}
              className={buttonVariants({ variant: "outline", className: "w-fit" })}
            >
              <ChevronLeft className="h-4 w-4" />
              {selectedProduct.name}
            </button>

            {mainView === "add-variant" && (
              <AddVariantForm
                product={
                  {
                    id: selectedProduct.id,
                    name: selectedProduct.name,
                    type: selectedProduct.type,
                    categoryName: selectedProduct.categoryName,
                    variantProperties: selectedProduct.variantProperties,
                  } satisfies ProductBasicInfo
                }
                ingredientOptions={{
                  ingredients,
                  composedRecipes: ingredientOptions.composedRecipes,
                  categories: ingredientOptions.categories,
                }}
                employeeId={employeeId}
                targetFoodCostPercent={targetFoodCostPercent}
                onSaved={() => handleSaved()}
              />
            )}

            {mainView === "edit-variant" && (
              <>
                {isLoadingDetail && <p className="text-sm text-muted-foreground">Cargando…</p>}
                {detailError && <p role="alert" className="text-sm text-destructive">{detailError}</p>}
                {editingDetail && !isLoadingDetail && selectedProduct.businessUnit === "PET_SHOP" && (() => {
                  const variant = selectedProduct.variants.find((v) => v.id === editingDetail.variantId);
                  return variant ? (
                    <PetVariantPanel
                      employeeId={employeeId}
                      variant={variant}
                      tracksExpiration={selectedProduct.tracksExpiration}
                    />
                  ) : null;
                })()}
                {editingDetail && !isLoadingDetail && (() => {
                  const variant = selectedProduct.variants.find((v) => v.id === editingDetail.variantId);
                  return variant ? (
                    <>
                      <PromoPriceCard key={`promo-${variant.id}`} employeeId={employeeId} variant={variant} />
                      <WholesalePriceCard key={variant.id} employeeId={employeeId} variant={variant} />
                    </>
                  ) : null;
                })()}
                {editingDetail && !isLoadingDetail && (
                  <EditRecipeForm
                    detail={editingDetail}
                    ingredientOptions={{
                      ingredients,
                      composedRecipes: ingredientOptions.composedRecipes,
                      categories: ingredientOptions.categories,
                    }}
                    employeeId={employeeId}
                    targetFoodCostPercent={targetFoodCostPercent}
                    onSaved={() => handleSaved()}
                    photosManagedElsewhere={selectedProduct.businessUnit === "PET_SHOP" && selectedProduct.type === "REVENTA_DIRECTA"}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      <ProductsMenu
        open={dialog?.kind === "menu"}
        onClose={() => setDialog(null)}
        showInactive={showInactive}
        onShowInactive={(show) => setFilters({ inactivos: show ? "1" : "" })}
        onLabels={() => setDialog({ kind: "labels" })}
        onNewCategory={() => setDialog({ kind: "new-category" })}
        onEditCategories={() => setDialog({ kind: "categories" })}
      />
      {dialog?.kind === "labels" && <LabelsDialog products={products} onClose={() => setDialog(null)} />}
      {dialog?.kind === "categories" && (
        <CategoriesDialog categories={categories} onEdit={(c) => setDialog({ kind: "edit-category", category: c })} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "new-category" && (
        <EditCategoryDialog
          category={null}
          defaultUnit={pills.unit}
          categories={categories}
          employeeId={employeeId}
          onClose={() => setDialog(null)}
          onSaved={(id) => {
            setDialog(null);
            // Se abre aunque esté vacía, para agregarle su primer producto.
            setFilters({ q: "", categoria: id });
            router.refresh();
          }}
        />
      )}
      {dialog?.kind === "edit-category" && (
        <EditCategoryDialog
          category={dialog.category}
          // Activos e inactivos, para borrarla.
          productCount={products.filter((p) => p.categoryId === dialog.category.id).length}
          categories={categories}
          employeeId={employeeId}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            router.refresh();
          }}
          onDeleted={() => {
            if (filters.categoria === dialog.category.id) setFilters({ categoria: dialog.category.parentId ?? "" });
            setDialog(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function qualityNotice({ missingData, total }: { missingData: number; total: number }) {
  if (missingData === 1) return "A 1 producto le falta algún dato.";
  if (missingData > 1) return `A ${missingData} productos les falta algún dato.`;
  return total === 1 ? "1 producto por revisar." : `${total} productos por revisar.`;
}
