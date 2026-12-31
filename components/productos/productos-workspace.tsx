"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CATALOG_QUALITY_HREF } from "@/lib/catalog-quality-shared";
import { BULK_PRICES_HREF } from "@/lib/bulk-prices-shared";
import { KITS_HREF } from "@/lib/kits-shared";
import type {
  RecipeOverviewProduct,
  ProductCategoryOption,
  IngredientOption,
  ComposedRecipeOption,
  VariantRecipeDetail,
  ProductBasicInfo,
  IngredientCategoryOption,
} from "@/lib/recipes";
import { ChevronLeft, Coffee, PawPrint, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { CategoryDrilldown, type DrilldownCategory } from "@/components/catalog/category-drilldown";
import { ProductCard } from "./product-card";
import { VariantsTable } from "./variants-table";
import { VariantPropertiesCard } from "./variant-properties-card";
import { NewProductForm, TraitPicker } from "./new-product-form";
import { AddVariantForm } from "./add-variant-form";
import { EditRecipeForm } from "./edit-recipe-form";
import type { BusinessUnit, ProductTrait } from "@prisma/client";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { BusinessUnitSelect } from "./business-unit-select";
import { CategoryIconPicker } from "./category-icon-picker";
import { PetVariantPanel } from "./pet-variant-panel";
import { WholesalePriceCard } from "./wholesale-price-card";
import { PromoPriceCard } from "./promo-price-card";
import { PetProductTools } from "./pet-product-tools";
import { brandList } from "@/lib/product-brand";
import {
  deleteProduct as deleteProductAction,
  fetchVariantRecipeDetail as fetchVariantRecipeDetailAction,
  setProductActive as setProductActiveAction,
  updateProductCategory as updateProductCategoryAction,
  deleteProductCategory as deleteProductCategoryAction,
  createProductCategory as createProductCategoryAction,
} from "@/actions/recipes";
import { Alert } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { withActionErrors } from "@/lib/action-result";
import { matchesSearch } from "@/lib/search";
import { useToast } from "@/components/ui/toast";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const fetchVariantRecipeDetail = withActionErrors(fetchVariantRecipeDetailAction);
const updateProductCategory = withActionErrors(updateProductCategoryAction);
const deleteProductCategory = withActionErrors(deleteProductCategoryAction);
const createProductCategory = withActionErrors(createProductCategoryAction);
const deleteProduct = withActionErrors(deleteProductAction);
const setProductActive = withActionErrors(setProductActiveAction);

type MainView = "browse" | "product-variants" | "new-product" | "add-variant" | "edit-variant";

// Vista única de /productos (mismo espíritu que PosWorkspace): categorías
// a la izquierda; al abrir un producto, la izquierda cambia a sus
// variantes; crear/editar producto o variante pasa a ser un panel de
// esta misma vista, sin navegar a otra URL — ver Parte B del plan
// "Productos + POS 2".
export function ProductosWorkspace({
  products,
  categories,
  ingredientOptions,
  targetFoodCostPercent,
  suppliers,
  employeeId,
  initialProductId,
  qualityIssues,
}: {
  initialProductId?: string;
  // Pendientes de Calidad del catálogo (lib/catalog-quality.ts).
  qualityIssues: number;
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
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId ?? null);
  const [mainView, setMainView] = useState<MainView>(initialProductId ? "product-variants" : "browse");
  const [, setEditingVariantId] = useState<string | null>(null);
  const [editingDetail, setEditingDetail] = useState<VariantRecipeDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [ingredients] = useState(ingredientOptions.ingredients);
  const [editingCategory, setEditingCategory] = useState<DrilldownCategory | null>(null);
  const [creatingCategory, setCreatingCategory] = useState(false);
  // Categoría recién creada: la lista la abre en cuanto llega del servidor.
  const [focusCategoryId, setFocusCategoryId] = useState<string | null>(null);
  // "+ Nuevo producto" desde una categoría vacía la trae ya elegida.
  const [newProductCategoryId, setNewProductCategoryId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const selectedProduct = products.find((p) => p.id === selectedProductId) ?? null;
  const brands = useMemo(() => brandList(products.map((p) => p.brand)), [products]);

  // Los productos inactivos (ej. el catálogo de demo reemplazado por el
  // menú real) se ocultan por default para no ensuciar la navegación
  // (QA-027); se pueden mostrar para reactivarlos.
  const [showInactive, setShowInactive] = useState(false);
  // Cafetería y Pet Shop por separado (negocio de la categoría): no se
  // mezclan bebidas con productos para perro.
  const [unit, setUnit] = useState<BusinessUnit>(
    products.find((p) => p.id === initialProductId)?.businessUnit ?? "CAFE"
  );
  const visibleProducts = (showInactive ? products : products.filter((p) => p.isActive)).filter(
    (p) => p.businessUnit === unit
  );

  // Todas las categorías del negocio, también las vacías (para poder
  // editarlas o borrarlas); las vacías se marcan "Sin productos".
  const productCountByCategory = new Map<string, number>();
  for (const p of products) productCountByCategory.set(p.categoryId, (productCountByCategory.get(p.categoryId) ?? 0) + 1);
  const drilldownCategories: DrilldownCategory[] = categories
    .filter((c) => c.businessUnit === unit || visibleProducts.some((p) => p.categoryId === c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      parentId: c.parentId,
      parentName: c.parentName,
      empty: !visibleProducts.some((p) => p.categoryId === c.id),
    }));

  function backToBrowse() {
    setSelectedProductId(null);
    setMainView("browse");
    setEditingDetail(null);
    setEditingVariantId(null);
  }

  function openProduct(product: RecipeOverviewProduct) {
    setSelectedProductId(product.id);
    setMainView("product-variants");
    setEditingDetail(null);
    setEditingVariantId(null);
  }

  function backToVariants() {
    setMainView("product-variants");
    setEditingDetail(null);
    setEditingVariantId(null);
  }

  function openVariant(variantId: string) {
    setEditingVariantId(variantId);
    setMainView("edit-variant");
    setDetailError(null);
    setIsLoadingDetail(true);
    startTransition(async () => {
      try {
        const detail = await fetchVariantRecipeDetail(variantId);
        setEditingDetail(detail);
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : "No se pudo cargar la variante.");
      } finally {
        setIsLoadingDetail(false);
      }
    });
  }

  function handleSaved(afterProductId?: string) {
    router.refresh();
    if (afterProductId) setSelectedProductId(afterProductId);
    setMainView("product-variants");
    setEditingDetail(null);
    setEditingVariantId(null);
  }

  function startNewProduct(categoryId: string | null) {
    setSelectedProductId(null);
    setNewProductCategoryId(categoryId);
    setMainView("new-product");
  }

  function productGrid(list: RecipeOverviewProduct[], emptyText: string, emptyCategoryId?: string) {
    if (list.length === 0) {
      const emptyCategory = emptyCategoryId ? categories.find((c) => c.id === emptyCategoryId) : null;
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{emptyText}</p>
          {emptyCategory && !products.some((p) => p.categoryId === emptyCategory.id) && (
            <Button variant="outline" onClick={() => startNewProduct(emptyCategory.id)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Agregar producto en {emptyCategory.name}
            </Button>
          )}
        </div>
      );
    }
    return (
      <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3 pr-1 sm:gap-4">
        {list.map((product) => (
          <ProductCard key={product.id} product={product} onSelect={openProduct} />
        ))}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">Productos</h1>
            <p className="text-sm text-muted-foreground">
              {unit === "CAFE"
                ? "Bebidas con receta, merch, souvenirs y tarjetas de regalo."
                : "Productos para perro: código de barras, existencias y caducidad."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:flex-shrink-0">
          {unit === "PET_SHOP" && (
            <Link href={KITS_HREF} className={buttonVariants({ variant: "outline", size: "sm", className: "whitespace-nowrap" })}>
              Kits
            </Link>
          )}
          <Link
            href={BULK_PRICES_HREF}
            className={buttonVariants({ variant: "outline", size: "sm", className: "whitespace-nowrap" })}
          >
            Cambiar precios
          </Link>
          <Link
            href={CATALOG_QUALITY_HREF}
            className={buttonVariants({ variant: "outline", size: "sm", className: "whitespace-nowrap" })}
          >
            Calidad del catálogo
            {qualityIssues > 0 && (
              <span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">{qualityIssues}</span>
            )}
          </Link>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm text-muted-foreground">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Mostrar inactivos
          </label>
          <Button
            className="whitespace-nowrap"
            onClick={() => startNewProduct(null)}
          >
            + Nuevo producto
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {mainView === "browse" && (
          <CategoryDrilldown
            // Al cambiar de negocio se vuelve a su primera categoría.
            key={unit}
            navHeader={
              <div role="group" aria-label="Negocio" className="flex flex-col gap-1">
                {(["CAFE", "PET_SHOP"] as const).map((value) => {
                  const Icon = value === "CAFE" ? Coffee : PawPrint;
                  const active = unit === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setUnit(value);
                        setQuery("");
                      }}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-lg border-2 px-3 py-2 text-left text-sm font-semibold transition-colors",
                        active ? "border-primary bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:bg-muted"
                      )}
                    >
                      <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                      {BUSINESS_UNIT_LABELS[value]}
                    </button>
                  );
                })}
              </div>
            }
            categories={drilldownCategories}
            query={query}
            onQueryChange={setQuery}
            searchPlaceholder="Buscar…"
            searchLabel="Buscar producto"
            onEditCategory={setEditingCategory}
            focusCategoryId={focusCategoryId}
            navFooter={
              <button
                type="button"
                onClick={() => setCreatingCategory(true)}
                className="flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-full border border-dashed border-border px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Plus className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                Nueva categoría
              </button>
            }
            renderLeaf={(categoryId) =>
              productGrid(
                visibleProducts.filter((p) => p.categoryId === categoryId),
                "Sin productos en esta categoría.",
                categoryId
              )
            }
            renderSearchResults={(q) =>
              productGrid(
                visibleProducts.filter((p) => matchesSearch(q, p.name)),
                `Sin resultados para "${q}".`
              )
            }
          />
        )}

        {mainView === "new-product" && (
          <div className="h-full overflow-y-auto">
            <NewProductForm
              categories={categories}
              initialCategoryId={newProductCategoryId}
              ingredientOptions={{
                ingredients,
                composedRecipes: ingredientOptions.composedRecipes,
                categories: ingredientOptions.categories,
              }}
              employeeId={employeeId}
              targetFoodCostPercent={targetFoodCostPercent}
              suppliers={suppliers}
              brands={brands}
              onSaved={handleSaved}
              onCancel={backToBrowse}
            />
          </div>
        )}

        {selectedProduct && mainView === "product-variants" && (
          <div className="h-full overflow-y-auto p-6">
            <div className="mx-auto flex max-w-3xl flex-col gap-4">
              <div>
                <button
                  type="button"
                  onClick={backToBrowse}
                  className={buttonVariants({ variant: "outline", className: "w-fit" })}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Categorías
                </button>
                <h2 className="mt-2 text-lg font-semibold">{selectedProduct.name}</h2>
                {/* Sin el subtítulo cuando repite el nombre ("Latte / Latte", E8). */}
                {selectedProduct.categoryName.trim().toLowerCase() !== selectedProduct.name.trim().toLowerCase() && (
                  <p className="text-sm text-muted-foreground">{selectedProduct.categoryName}</p>
                )}
              </div>

              {selectedProduct.businessUnit === "PET_SHOP" && selectedProduct.type === "REVENTA_DIRECTA" && (
                <PetProductTools product={selectedProduct} employeeId={employeeId} brands={brands} />
              )}

              <VariantsTable
                product={selectedProduct}
                employeeId={employeeId}
                onOpenVariant={openVariant}
                onAddVariant={() => {
                  setMainView("add-variant");
                  setEditingDetail(null);
                  setEditingVariantId(null);
                }}
              />

              {selectedProduct.type === "REVENTA_DIRECTA" && (
                <VariantPropertiesCard product={selectedProduct} employeeId={employeeId} />
              )}

              <ProductDangerZone
                product={selectedProduct}
                employeeId={employeeId}
                onDeleted={() => {
                  backToBrowse();
                  router.refresh();
                }}
              />
            </div>
          </div>
        )}

        {selectedProduct && (mainView === "add-variant" || mainView === "edit-variant") && (
          <div className="h-full overflow-y-auto p-6">
            <div className="mx-auto flex max-w-xl flex-col gap-4">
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
      </div>

      {creatingCategory && (
        <EditCategoryDialog
          category={null}
          defaultUnit={unit}
          categories={categories}
          employeeId={employeeId}
          onClose={() => setCreatingCategory(false)}
          onSaved={(id) => {
            setCreatingCategory(false);
            setQuery("");
            setFocusCategoryId(id);
            router.refresh();
          }}
        />
      )}

      {editingCategory && (
        <EditCategoryDialog
          category={editingCategory}
          productCount={productCountByCategory.get(editingCategory.id) ?? 0}
          categories={categories}
          employeeId={employeeId}
          onClose={() => setEditingCategory(null)}
          onSaved={() => {
            setEditingCategory(null);
            router.refresh();
          }}
          onDeleted={() => {
            setEditingCategory(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

// Eliminar (o archivar, si ya tiene ventas) y reactivar el producto.
function ProductDangerZone({
  product,
  employeeId,
  onDeleted,
}: {
  product: RecipeOverviewProduct;
  employeeId: string;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const { result } = await deleteProduct({ employeeId, productId: product.id });
        setConfirmOpen(false);
        notify(
          result === "deleted"
            ? `${product.name} se mandó a la papelera (30 días para recuperarlo).`
            : `${product.name} ya tiene ventas u otros registros: se archivó (no aparece en caja ni en la tienda).`
        );
        onDeleted();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo eliminar.");
      }
    });
  }

  function reactivate() {
    setError(null);
    startTransition(async () => {
      try {
        await setProductActive({ employeeId, productId: product.id, isActive: true });
        notify(`${product.name} reactivado.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo reactivar.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      {!product.isActive && (
        <p className="text-sm text-muted-foreground">
          Producto archivado: no aparece en caja ni en la tienda en línea.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!product.isActive && (
          <Button type="button" className="h-11" disabled={isPending} onClick={reactivate}>
            Reactivar producto
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11 text-destructive" disabled={isPending} onClick={() => setConfirmOpen(true)}>
          Eliminar producto
        </Button>
      </div>
      {error && !confirmOpen && <Alert variant="error">{error}</Alert>}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title={`Eliminar ${product.name}`}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Va a la papelera con sus variantes{product.businessUnit === "PET_SHOP" ? ", fotos y existencias" : " y recetas"}: se
            puede recuperar 30 días en Administración → Papelera. Si ya se vendió alguna vez, en lugar de eso se archiva para no
            perder el historial de ventas.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className="h-11" disabled={isPending} onClick={remove}>
              {isPending ? "Eliminando…" : "Eliminar"}
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={isPending} onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

// category = null: "+ Nueva categoría" (mismo formulario, en el negocio
// que se está viendo).
function EditCategoryDialog({
  category,
  productCount = 0,
  defaultUnit = "CAFE",
  categories,
  employeeId,
  onClose,
  onSaved,
  onDeleted,
}: {
  category: DrilldownCategory | null;
  // Productos de la categoría (activos e inactivos), para borrarla.
  productCount?: number;
  defaultUnit?: BusinessUnit;
  categories: ProductCategoryOption[];
  employeeId: string;
  onClose: () => void;
  onSaved: (categoryId: string) => void;
  onDeleted?: () => void;
}) {
  const isNew = category === null;
  const current = category ? categories.find((c) => c.id === category.id) : undefined;
  const [name, setName] = useState(category?.name ?? "");
  const [shortName, setShortName] = useState(current?.shortName ?? "");
  const [icon, setIcon] = useState<string | null>(category?.icon ?? null);
  const [parentId, setParentId] = useState(category?.parentId ?? "");
  const [businessUnit, setBusinessUnit] = useState<BusinessUnit>(current?.businessUnit ?? defaultUnit);
  const parentUnit = categories.find((c) => c.id === parentId)?.businessUnit ?? null;
  const [traits, setTraits] = useState<ProductTrait[]>(current?.traits ?? []);
  const [inheritTraits, setInheritTraits] = useState(current?.inheritTraits ?? true);
  const parentName = categories.find((c) => c.id === parentId)?.name ?? null;
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  // Al crear, solo las principales del negocio que se está viendo.
  const parentOptions = categories.filter(
    (c) => c.id !== category?.id && !c.parentId && (!isNew || c.businessUnit === businessUnit)
  );
  // Solo 2 niveles: una categoría con subcategorías no va dentro de otra.
  const childCount = category ? categories.filter((c) => c.parentId === category.id).length : 0;
  // Borrar: sus productos pasan a otra categoría del mismo negocio.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const moveOptions = categories.filter((c) => c.id !== category?.id && c.businessUnit === current?.businessUnit);

  function handleDelete() {
    if (!category) return;
    setError(null);
    startTransition(async () => {
      try {
        await deleteProductCategory({ employeeId, categoryId: category.id, moveToCategoryId: moveTo || undefined });
        notify(`Categoría ${category.name} borrada.`);
        onDeleted?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo borrar la categoría.");
      }
    });
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      try {
        const fields = {
          employeeId,
          name,
          icon: icon || undefined,
          parentId: parentId || undefined,
          businessUnit,
          shortName,
          traits,
          inheritTraits: !!parentId && inheritTraits,
        };
        if (category) {
          await updateProductCategory({ ...fields, categoryId: category.id });
          onSaved(category.id);
          notify("Categoría actualizada.");
        } else {
          const created = await createProductCategory(fields);
          onSaved(created.id);
          notify("Categoría creada.");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar la categoría.");
      }
    });
  }

  return (
    <Dialog open onOpenChange={onClose} title={isNew ? "Nueva categoría" : "Editar categoría"}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="edit-category-name">Nombre</Label>
          <Input
            id="edit-category-name"
            value={name}
            maxLength={60}
            autoFocus={isNew}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {(parentUnit ?? businessUnit) === "PET_SHOP" && !parentId && (
          <div className="flex flex-col gap-1">
            <Label htmlFor="edit-category-short">Nombre corto en la tienda (opcional)</Label>
            <Input
              id="edit-category-short"
              maxLength={24}
              value={shortName}
              placeholder={name}
              onChange={(e) => setShortName(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Para la etiqueta de las tarjetas (ej. &quot;Segunda mano&quot;). En filtros y menú sale el nombre completo.
            </p>
          </div>
        )}
        <CategoryIconPicker value={icon} onChange={setIcon} />
        {childCount > 0 ? (
          <p className="text-sm text-muted-foreground">
            Tiene {childCount} {childCount === 1 ? "subcategoría" : "subcategorías"}, así que es una categoría principal.
          </p>
        ) : (
        <div className="flex flex-col gap-1">
          <Label htmlFor="edit-category-parent">Categoría padre (opcional)</Label>
          <Select id="edit-category-parent" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">Sin categoría padre</option>
            {parentOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        )}
        {parentUnit ? (
          <p className="text-sm text-muted-foreground">
            Negocio: <span className="font-medium text-foreground">{BUSINESS_UNIT_LABELS[parentUnit]}</span> — lo hereda de su
            categoría padre.
          </p>
        ) : (
          <BusinessUnitSelect
            id="edit-category-unit"
            value={businessUnit}
            onChange={setBusinessUnit}
            hint="Se aplica también a sus subcategorías."
          />
        )}
        {parentId && parentName && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={inheritTraits} onChange={(e) => setInheritTraits(e.target.checked)} />
            <span>Al dar de alta un producto, pide lo mismo que {parentName}</span>
          </label>
        )}
        {!(parentId && inheritTraits) && (
          <TraitPicker unit={parentUnit ?? businessUnit} value={traits} onChange={setTraits} />
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={handleSave} disabled={isPending || !name.trim()}>
            {isPending ? "Guardando..." : isNew ? "Crear categoría" : "Guardar"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        </div>
        {category && (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            {childCount > 0 ? (
              <p className="text-sm text-muted-foreground">
                Para borrarla, primero borra o mueve sus subcategorías.
              </p>
            ) : !confirmDelete ? (
              <Button type="button" variant="outline" className="w-fit text-destructive" onClick={() => setConfirmDelete(true)}>
                Borrar categoría
              </Button>
            ) : (
              <>
                {productCount > 0 ? (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="delete-category-move">
                      Tiene {productCount} {productCount === 1 ? "producto" : "productos"}. ¿A qué categoría {productCount === 1 ? "pasa" : "pasan"}?
                    </Label>
                    <Select id="delete-category-move" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                      <option value="">Elige una categoría</option>
                      {moveOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <p className="text-sm">¿Borrar {category.name}? No tiene productos.</p>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={isPending || (productCount > 0 && !moveTo)}
                    onClick={handleDelete}
                  >
                    {isPending ? "Borrando..." : "Sí, borrar"}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    No
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
