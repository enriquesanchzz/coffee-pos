"use client";

import { useState, useTransition } from "react";
import type { BusinessUnit, ProductType, VariantTemperature } from "@prisma/client";
import type { ProductCategoryOption, IngredientOption, ComposedRecipeOption, IngredientCategoryOption } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChevronLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { createProductWithRecipe as createProductWithRecipeAction, type RecipeLineInput } from "@/actions/recipes";
import { emptyLine, initialLine, type LineDraft } from "./recipe-lines-editor";
import { modifierOptionsToInput, type ModifierOptionDraft } from "./modifier-options-editor";
import { VariantFields } from "./variant-fields";
import { BusinessUnitSelect } from "./business-unit-select";
import { CategoryIconPicker } from "./category-icon-picker";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { randomId } from "@/lib/id";
import { MultiImageUpload } from "@/components/ui/multi-image-upload";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TagInput } from "@/components/ui/tag-input";
import { COMMON_ALLERGENS } from "@/lib/allergens";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createProductWithRecipe = withActionErrors(createProductWithRecipeAction);

type VariantDraft = {
  key: string;
  name: string;
  price: string;
  lines: LineDraft[];
  temperature: VariantTemperature | "";
  sizeOz: string;
  milkOptions: ModifierOptionDraft[];
  extraOptions: ModifierOptionDraft[];
  size: string;
  color: string;
  note: string;
  // Pet Shop de reventa: piezas con las que arranca (y caducidad si es comestible).
  initialStock: string;
  initialExpiration: string;
};

// Usada por "+ Agregar variante" (solo en el cliente, después de montar).
function emptyVariant(): VariantDraft {
  return {
    key: randomId(),
    name: "",
    price: "0",
    lines: [emptyLine()],
    temperature: "",
    sizeOz: "",
    milkOptions: [],
    extraOptions: [],
    size: "",
    color: "",
    note: "",
    initialStock: "",
    initialExpiration: "",
  };
}

// Estado inicial del formulario (useState corre en SSR y al hidratar) — key
// fijo para no romper la hidratación, ver nota en recipe-lines-editor.tsx.
function initialVariant(): VariantDraft {
  return {
    key: "variant-inicial",
    name: "",
    price: "0",
    lines: [initialLine()],
    temperature: "",
    sizeOz: "",
    milkOptions: [],
    extraOptions: [],
    size: "",
    color: "",
    note: "",
    initialStock: "",
    initialExpiration: "",
  };
}

function linesToInput(lines: LineDraft[]): RecipeLineInput[] {
  return lines
    .filter((l) => l.ref)
    .map((l) => {
      const [kind, refId] = l.ref.split(":");
      return {
        ingredientId: kind === "ingredient" ? refId : undefined,
        composedRecipeId: kind === "composed" ? refId : undefined,
        quantity: Number(l.quantity) || 0,
        unit: l.unit,
      };
    });
}

const NEW_CATEGORY_VALUE = "__new__";

export function NewProductForm({
  categories,
  ingredientOptions,
  employeeId,
  targetFoodCostPercent,
  onSaved,
  onCancel,
}: {
  categories: ProductCategoryOption[];
  ingredientOptions: {
    ingredients: IngredientOption[];
    composedRecipes: ComposedRecipeOption[];
    categories: IngredientCategoryOption[];
  };
  employeeId: string;
  targetFoodCostPercent: number;
  onSaved: (newProductId: string) => void;
  onCancel: () => void;
}) {
  const [productType, setProductType] = useState<ProductType>("RECETA");
  const [productName, setProductName] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [onlineDescription, setOnlineDescription] = useState("");
  const [allergenTags, setAllergenTags] = useState<string[]>([]);
  // Sin preselección: antes quedaba en la primera categoría ("Bagels") y
  // un producto nuevo podía terminar ahí sin que nadie lo eligiera (QA-009).
  const [categoryId, setCategoryId] = useState(categories.length > 0 ? "" : NEW_CATEGORY_VALUE);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryIcon, setNewCategoryIcon] = useState<string | null>(null);
  const [newCategoryUnit, setNewCategoryUnit] = useState<BusinessUnit>("CAFE");
  const [variants, setVariants] = useState<VariantDraft[]>([initialVariant()]);
  // Reventa: la mayoría tiene una sola presentación — entonces no se pide
  // "variante": solo precio (y existencias); la variante "Única" se crea sola.
  const [hasVariants, setHasVariants] = useState(false);
  const [tracksExpiration, setTracksExpiration] = useState(false);
  const [ingredients, setIngredients] = useState(ingredientOptions.ingredients);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  const standaloneCategories = categories.filter((c) => !c.parentId);
  const categoriesByParent = new Map<string, ProductCategoryOption[]>();
  for (const c of categories) {
    if (c.parentId && c.parentName) {
      categoriesByParent.set(c.parentName, [...(categoriesByParent.get(c.parentName) ?? []), c]);
    }
  }

  const selectedUnit: BusinessUnit | null =
    categoryId === NEW_CATEGORY_VALUE ? newCategoryUnit : (categories.find((c) => c.id === categoryId)?.businessUnit ?? null);
  const isRetail = productType === "REVENTA_DIRECTA";
  const isPetRetail = isRetail && selectedUnit === "PET_SHOP";
  const singleVariant = isRetail && !hasVariants;
  const variantsToSave = singleVariant ? [{ ...variants[0], name: SINGLE_VARIANT_NAME }] : variants;

  function updateVariant(key: string, patch: Partial<VariantDraft>) {
    setVariants((prev) => prev.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  }

  function handleSubmit() {
    setError(null);

    if (!productName.trim()) {
      setError("Captura el nombre del producto.");
      return;
    }
    if (!categoryId) {
      setError("Elige una categoría.");
      return;
    }

    startTransition(async () => {
      try {
        const created = await createProductWithRecipe({
          employeeId,
          productName,
          type: productType,
          photos,
          onlineDescription: productType === "REVENTA_DIRECTA" ? onlineDescription : undefined,
          allergenTags,
          categoryId: categoryId === NEW_CATEGORY_VALUE ? undefined : categoryId,
          newCategoryName: categoryId === NEW_CATEGORY_VALUE ? newCategoryName : undefined,
          newCategoryIcon: categoryId === NEW_CATEGORY_VALUE ? newCategoryIcon || undefined : undefined,
          newCategoryBusinessUnit: categoryId === NEW_CATEGORY_VALUE ? newCategoryUnit : undefined,
          tracksExpiration: isPetRetail && tracksExpiration,
          variants: variantsToSave.map((v) => ({
            name: v.name,
            price: Number(v.price) || 0,
            lines: linesToInput(v.lines),
            temperature: v.temperature || undefined,
            sizeOz: v.sizeOz ? Number(v.sizeOz) : undefined,
            milkOptions: modifierOptionsToInput(v.milkOptions),
            extraOptions: modifierOptionsToInput(v.extraOptions),
            size: v.size || undefined,
            color: v.color || undefined,
            note: v.note || undefined,
            initialStock: isPetRetail && v.initialStock.trim() ? Number(v.initialStock) : undefined,
            initialExpiration: isPetRetail && tracksExpiration && v.initialExpiration ? v.initialExpiration : undefined,
          })),
        });
        onSaved(created.id);
        notify("Producto creado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo crear el producto.");
      }
    });
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <div>
        <button type="button" onClick={onCancel} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Productos
        </button>
        <h1 className="mt-2 text-lg font-semibold">Nuevo producto</h1>
        <p className="text-sm text-muted-foreground">
          Crea el producto, sus variantes y — si es una bebida — la receta de cada una.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Datos del producto</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label>Tipo de producto</Label>
            <div className="flex gap-2">
              {(
                [
                  { value: "RECETA" as const, label: "Bebida (con receta)" },
                  { value: "REVENTA_DIRECTA" as const, label: "Reventa directa (merch, souvenirs, tarjetas)" },
                ]
              ).map((opt) => (
                <button
                  aria-pressed={productType === opt.value}
                  key={opt.value}
                  type="button"
                  onClick={() => setProductType(opt.value)}
                  className={cn(
                    "flex-1 rounded-md border border-border px-3 py-2 text-sm",
                    productType === opt.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="product-name">Nombre</Label>
            <Input
              id="product-name"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="ej. Mocha"
            />
          </div>

          <MultiImageUpload
            id="product-photos"
            label="Fotos (opcional)"
            value={photos}
            onChange={setPhotos}
            hint="Puedes elegir varias a la vez. La principal (★ para cambiarla) es la del POS y la tienda."
          />
          {productType === "REVENTA_DIRECTA" && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="product-description">Descripción (opcional)</Label>
              <textarea
                id="product-description"
                rows={3}
                maxLength={1000}
                value={onlineDescription}
                onChange={(e) => setOnlineDescription(e.target.value)}
                placeholder="Materiales, medidas, para qué mascota es…"
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <p className="text-xs text-muted-foreground">Se muestra en la tienda en línea (productos de Pet Shop).</p>
            </div>
          )}
          <TagInput
            id="product-allergens"
            label="Contiene (alérgenos para mascotas, opcional)"
            value={allergenTags}
            onChange={setAllergenTags}
            suggestions={COMMON_ALLERGENS}
            placeholder="ej. pollo — Enter para agregar"
            hint="Si una mascota del cliente es alérgica a algo de aquí, caja muestra un aviso. Aplica a todas las variantes."
          />

          <div className="flex flex-col gap-1">
            <Label htmlFor="product-category">Categoría</Label>
            <Select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="" disabled>
                Elige una categoría…
              </option>
              {standaloneCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              {Array.from(categoriesByParent.entries()).map(([parentName, cats]) => (
                <optgroup key={parentName} label={parentName}>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value={NEW_CATEGORY_VALUE}>+ Nueva categoría</option>
            </Select>
          </div>

          {categoryId === NEW_CATEGORY_VALUE && (
            <>
              <div className="flex flex-col gap-1">
                <Label htmlFor="new-category-name">Nombre de la categoría nueva</Label>
                <Input
                  id="new-category-name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="ej. Café frío"
                />
              </div>
              <BusinessUnitSelect id="new-category-unit" value={newCategoryUnit} onChange={setNewCategoryUnit} />
              <CategoryIconPicker value={newCategoryIcon} onChange={setNewCategoryIcon} />
            </>
          )}
        </CardContent>
      </Card>

      {isRetail && (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-4">
            <SegmentedControl
              label="Presentaciones"
              options={[
                { value: "una", label: "Una sola presentación" },
                { value: "varias", label: "Varias (tallas, colores, tamaños)" },
              ]}
              value={hasVariants ? "varias" : "una"}
              onChange={(v) => setHasVariants(v === "varias")}
            />
            {isPetRetail && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={tracksExpiration}
                  onChange={(e) => setTracksExpiration(e.target.checked)}
                />
                <span>
                  <span className="font-medium">Comestible (snacks, premios)</span>
                  <span className="block text-muted-foreground">Cada entrada de mercancía pide su fecha de caducidad.</span>
                </span>
              </label>
            )}
          </CardContent>
        </Card>
      )}

      {singleVariant ? (
        <Card>
          <CardHeader>
            <CardTitle>{isPetRetail ? "Precio y existencias" : "Precio"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="single-price">Precio</Label>
              <Input
                id="single-price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={variants[0].price}
                onChange={(e) => updateVariant(variants[0].key, { price: e.target.value })}
                className="w-40"
              />
            </div>
            {isPetRetail && (
              <InitialStockFields
                idPrefix="single"
                variant={variants[0]}
                tracksExpiration={tracksExpiration}
                onChange={(patch) => updateVariant(variants[0].key, patch)}
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <>
      {variants.map((variant, index) => (
        <Card key={variant.key}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Variante {index + 1}</CardTitle>
            {variants.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setVariants((prev) => prev.filter((v) => v.key !== variant.key))}
              >
                Quitar variante
              </Button>
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <VariantFields
              idPrefix={variant.key}
              productType={productType}
              name={variant.name}
              onNameChange={(v) => updateVariant(variant.key, { name: v })}
              price={variant.price}
              onPriceChange={(v) => updateVariant(variant.key, { price: v })}
              temperature={variant.temperature}
              onTemperatureChange={(v) => updateVariant(variant.key, { temperature: v })}
              sizeOz={variant.sizeOz}
              onSizeOzChange={(v) => updateVariant(variant.key, { sizeOz: v })}
              size={variant.size}
              onSizeChange={(v) => updateVariant(variant.key, { size: v })}
              color={variant.color}
              onColorChange={(v) => updateVariant(variant.key, { color: v })}
              note={variant.note}
              onNoteChange={(v) => updateVariant(variant.key, { note: v })}
              lines={variant.lines}
              onLinesChange={(v) => updateVariant(variant.key, { lines: v })}
              milkOptions={variant.milkOptions}
              onMilkOptionsChange={(v) => updateVariant(variant.key, { milkOptions: v })}
              extraOptions={variant.extraOptions}
              onExtraOptionsChange={(v) => updateVariant(variant.key, { extraOptions: v })}
              ingredients={ingredients}
              composedRecipes={ingredientOptions.composedRecipes}
              categories={ingredientOptions.categories}
              onIngredientCreated={(ingredient) => setIngredients((prev) => [...prev, ingredient])}
              employeeId={employeeId}
              targetFoodCostPercent={targetFoodCostPercent}
            />
            {isPetRetail && (
              <InitialStockFields
                idPrefix={variant.key}
                variant={variant}
                tracksExpiration={tracksExpiration}
                onChange={(patch) => updateVariant(variant.key, patch)}
              />
            )}
          </CardContent>
        </Card>
      ))}

      <Button
        type="button"
        variant="outline"
        onClick={() => setVariants((prev) => [...prev, emptyVariant()])}
      >
        + Agregar variante
      </Button>
        </>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <Button onClick={handleSubmit} disabled={isPending} className="h-11">
          {isPending ? "Guardando..." : "Crear producto"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending} className="h-11">
          Cancelar
        </Button>
      </div>
    </div>
  );
}

// Nombre de la variante que se crea sola cuando el producto tiene una sola
// presentación (no se le pide al usuario).
const SINGLE_VARIANT_NAME = "Única";

// Pet Shop de reventa: piezas con las que arranca la variante al darla de
// alta (opcional; después se agregan en la variante o con Compras).
function InitialStockFields({
  idPrefix,
  variant,
  tracksExpiration,
  onChange,
}: {
  idPrefix: string;
  variant: VariantDraft;
  tracksExpiration: boolean;
  onChange: (patch: Partial<VariantDraft>) => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="flex w-40 flex-col gap-1">
        <Label htmlFor={`${idPrefix}-stock`}>Existencias iniciales</Label>
        <Input
          id={`${idPrefix}-stock`}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          placeholder="0"
          value={variant.initialStock}
          onChange={(e) => onChange({ initialStock: e.target.value })}
        />
      </div>
      {tracksExpiration && Number(variant.initialStock) > 0 && (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${idPrefix}-expiration`}>Caducidad</Label>
          <Input
            id={`${idPrefix}-expiration`}
            type="date"
            value={variant.initialExpiration}
            onChange={(e) => onChange({ initialExpiration: e.target.value })}
          />
        </div>
      )}
      <p className="basis-full text-xs text-muted-foreground">Piezas que tienes hoy. Las siguientes entradas, en el producto o en Compras.</p>
    </div>
  );
}
