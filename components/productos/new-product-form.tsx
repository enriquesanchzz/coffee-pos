"use client";

import { sectionContentClass } from "@/components/layout/module-classes";
import { useEffect, useState, useTransition } from "react";
import type { BusinessUnit, ChewLevel, DogSize, ItemCondition, ProductTrait, VariantTemperature } from "@prisma/client";
import type { ProductCategoryOption, IngredientOption, ComposedRecipeOption, IngredientCategoryOption } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChevronLeft, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import {
  duplicateCombination,
  normalizeProperties,
  PROPERTIES_MAX,
  PROPERTY_NAME_MAX,
  PROPERTY_SUGGESTIONS,
  PROPERTY_VALUE_MAX,
  variantNameFromValues,
} from "@/lib/variant-properties-shared";
import { createProductWithRecipe as createProductWithRecipeAction, type RecipeLineInput } from "@/actions/recipes";
import { emptyLine, initialLine, type LineDraft } from "./recipe-lines-editor";
import { modifierOptionsToInput, type ModifierOptionDraft } from "./modifier-options-editor";
import { VariantFields } from "./variant-fields";
import { CategoryIconPicker } from "./category-icon-picker";
import { computeLinesCost } from "./recipe-cost";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { randomId } from "@/lib/id";
import { MultiImageUpload } from "@/components/ui/multi-image-upload";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TagInput } from "@/components/ui/tag-input";
import { COMMON_ALLERGENS } from "@/lib/allergens";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { effectiveTraits, hasTrait, traitsForUnit, traitsSummary } from "@/lib/product-traits";
import { CHEW_LEVELS, ITEM_CONDITIONS, KEY_POINTS_MAX } from "@/lib/store-sheet";
import { BrandInput } from "./brand-input";
import { DOG_SIZES } from "@/lib/store-look";
import { LOT_NUMBER_MAX, STORAGE_LOCATION_MAX } from "@/lib/stock-item-settings-shared";

// Alta de producto guiada (dic 2026), una página que se va abriendo:
// 1 Negocio → 2 Categoría (solo las del negocio) → 3 Producto (nombre,
// descripción, características y variantes) → 4 Costo y precio →
// 5 Existencias → 6 Código de barras. Solo se pregunta lo que pide la
// categoría (lib/product-traits.ts): talla en ropa, ingredientes en
// premios, receta en bebidas…

const createProductWithRecipe = withActionErrors(createProductWithRecipeAction);

type CodeMode = "generar" | "fabricante" | "ninguno";

type VariantDraft = {
  key: string;
  name: string;
  price: string;
  cost: string;
  lines: LineDraft[];
  temperature: VariantTemperature | "";
  sizeOz: string;
  milkOptions: ModifierOptionDraft[];
  extraOptions: ModifierOptionDraft[];
  size: string;
  color: string;
  neckCm: string;
  chestCm: string;
  backCm: string;
  weightMinKg: string;
  weightMaxKg: string;
  initialStock: string;
  initialExpiration: string;
  initialLot: string;
  lowStockAlert: string;
  storageLocation: string;
  codeMode: CodeMode;
  barcode: string;
  // Valor de cada propiedad elegida (Color, Tamaño…), en orden.
  propertyValues: string[];
};

function blankVariant(key: string, lines: LineDraft[]): VariantDraft {
  return {
    key,
    name: "",
    price: "",
    cost: "",
    lines,
    temperature: "",
    sizeOz: "",
    milkOptions: [],
    extraOptions: [],
    size: "",
    color: "",
    neckCm: "",
    chestCm: "",
    backCm: "",
    weightMinKg: "",
    weightMaxKg: "",
    initialStock: "",
    initialExpiration: "",
    initialLot: "",
    lowStockAlert: "",
    storageLocation: "",
    codeMode: "generar",
    barcode: "",
    propertyValues: [],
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

// Nombre de la variante que se crea sola cuando el producto no tiene variantes.
const SINGLE_VARIANT_NAME = "Única";
const NEW_CATEGORY = "__nueva__";
const NEW_SUPPLIER = "__nuevo__";

type NewCategoryDraft = { name: string; parentId: string; sameAsParent: boolean; traits: ProductTrait[]; icon: string | null };
const EMPTY_NEW_CATEGORY: NewCategoryDraft = { name: "", parentId: "", sameAsParent: true, traits: [], icon: null };

export function NewProductForm({
  categories,
  initialCategoryId,
  ingredientOptions,
  employeeId,
  targetFoodCostPercent,
  suppliers,
  brands,
  onSaved,
  onCancel,
}: {
  categories: ProductCategoryOption[];
  // Desde una categoría vacía: negocio y categoría ya elegidos.
  initialCategoryId?: string | null;
  ingredientOptions: {
    ingredients: IngredientOption[];
    composedRecipes: ComposedRecipeOption[];
    categories: IngredientCategoryOption[];
  };
  employeeId: string;
  targetFoodCostPercent: number;
  suppliers: { id: string; name: string }[];
  // Marcas ya capturadas, para sugerirlas.
  brands: string[];
  onSaved: (newProductId: string) => void;
  onCancel: () => void;
}) {
  const initialCategory = categories.find((c) => c.id === initialCategoryId) ?? null;
  const [unit, setUnit] = useState<BusinessUnit | null>(initialCategory?.businessUnit ?? null);
  const [categoryId, setCategoryId] = useState(initialCategory?.id ?? "");
  const [newCategory, setNewCategory] = useState<NewCategoryDraft>(EMPTY_NEW_CATEGORY);
  const [name, setName] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  // Se vende en caja pero no aparece en la tienda en línea.
  const [hideOnline, setHideOnline] = useState(false);
  const [description, setDescription] = useState("");
  const [brand, setBrand] = useState("");
  const [keyPoints, setKeyPoints] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [chewLevel, setChewLevel] = useState<ChewLevel | "">("");
  const [dogSizes, setDogSizes] = useState<DogSize[]>([]);
  const [condition, setCondition] = useState<ItemCondition | "">("");
  const [conditionNote, setConditionNote] = useState("");
  const [breeds, setBreeds] = useState<string[]>([]);
  // Tamaño de un producto sin variantes (con variantes va como propiedad).
  const [singleSize, setSingleSize] = useState("");
  const [hasVariants, setHasVariants] = useState(false);
  // En qué cambian las variantes; null = lo que sugiere la categoría.
  const [chosenProperties, setChosenProperties] = useState<string[] | null>(null);
  const [customProperty, setCustomProperty] = useState("");
  useEffect(() => setChosenProperties(null), [categoryId]);
  // Key fijo en el estado inicial (SSR + hidratación), ver recipe-lines-editor.tsx.
  const [variants, setVariants] = useState<VariantDraft[]>([blankVariant("variante-inicial", [initialLine()])]);
  const [supplierChoice, setSupplierChoice] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [ingredients, setIngredients] = useState(ingredientOptions.ingredients);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  // --- Lo que pide la categoría -------------------------------------------------
  const unitCategories = unit ? categories.filter((c) => c.businessUnit === unit) : [];
  const roots = unitCategories.filter((c) => !c.parentId);
  const selected = categories.find((c) => c.id === categoryId) ?? null;
  const activeRootId = categoryId === NEW_CATEGORY ? null : (selected?.parentId ?? selected?.id ?? null);
  const activeRoot = roots.find((r) => r.id === activeRootId) ?? null;
  const children = activeRoot ? unitCategories.filter((c) => c.parentId === activeRoot.id) : [];
  const newParent = roots.find((r) => r.id === newCategory.parentId) ?? null;

  const traits: ProductTrait[] =
    categoryId === NEW_CATEGORY
      ? newParent && newCategory.sameAsParent
        ? effectiveTraits(newParent.id, categories)
        : newCategory.traits
      : categoryId
        ? effectiveTraits(categoryId, categories)
        : [];
  const prepared = hasTrait(traits, "PREPARADO");
  const asks = (t: ProductTrait) => hasTrait(traits, t);
  const tracksStock = unit === "PET_SHOP" && !prepared;
  const canCost = tracksStock;
  const canBarcode = !prepared;

  // Propiedades de las variantes (lib/variant-properties-shared.ts): la
  // categoría sugiere Talla y/o Color; se pueden cambiar (hasta 2).
  const suggestedProperties = [
    ...(asks("TALLA") ? ["Talla"] : []),
    ...(asks("TAMANO") ? ["Tamaño"] : []),
    ...(asks("COLOR") ? ["Color"] : []),
  ].slice(0, PROPERTIES_MAX);
  // Sin variantes, un tamaño capturado se guarda como su propiedad.
  const singleSizeValue = !hasVariants && !prepared && asks("TAMANO") ? singleSize.trim() : "";
  const properties = hasVariants && !prepared ? (chosenProperties ?? suggestedProperties) : [];
  const savedProperties = hasVariants ? properties : singleSizeValue ? ["Tamaño"] : [];
  const valuesOf = (v: VariantDraft) => properties.map((_, i) => v.propertyValues[i] ?? "");
  const variantName = (v: VariantDraft) => (properties.length > 0 ? variantNameFromValues(valuesOf(v)) : v.name.trim());

  function toggleProperty(property: string) {
    const current = properties;
    const next = current.includes(property) ? current.filter((p) => p !== property) : [...current, property].slice(0, PROPERTIES_MAX);
    setChosenProperties(next);
    // Los valores capturados siguen a su propiedad.
    setVariants((rows) => rows.map((v) => ({ ...v, propertyValues: next.map((p) => v.propertyValues[current.indexOf(p)] ?? "") })));
  }

  const list = hasVariants ? variants : variants.slice(0, 1);
  const categoryReady = categoryId === NEW_CATEGORY ? !!newCategory.name.trim() : !!categoryId;
  const productReady = categoryReady && !!name.trim() && (!hasVariants || variants.every((v) => (properties.length > 0 ? valuesOf(v).every((x) => x.trim()) : v.name.trim())));
  const pricesReady = productReady && list.every((v) => Number(v.price) > 0);

  // Pasos visibles (5 y 6 dependen de la categoría) numerados en orden.
  const steps = ["negocio", "categoria", "producto", "precio", ...(tracksStock ? ["existencias"] : []), ...(canBarcode ? ["codigo"] : [])];
  const stepNumber = (id: string) => steps.indexOf(id) + 1;

  function chooseUnit(next: BusinessUnit) {
    if (next === unit) return;
    setUnit(next);
    setCategoryId("");
    setNewCategory(EMPTY_NEW_CATEGORY);
  }

  function updateVariant(key: string, patch: Partial<VariantDraft>) {
    setVariants((prev) => prev.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  }

  function variantLabel(v: VariantDraft) {
    return hasVariants ? variantName(v) || "Variante sin nombre" : name.trim() || "Producto";
  }

  function handleSubmit() {
    setError(null);
    if (!pricesReady) {
      setError("Completa el nombre, las variantes y el precio de cada una.");
      return;
    }
    const repeated = properties.length > 0 ? duplicateCombination(list.map(valuesOf)) : null;
    if (repeated) {
      setError(`Hay dos variantes ${repeated}: cambia alguna.`);
      return;
    }
    const comestible = asks("COMESTIBLE") && tracksStock;
    const missingExpiry = comestible && list.find((v) => Number(v.initialStock) > 0 && !v.initialExpiration);
    if (missingExpiry) {
      setError(`${variantLabel(missingExpiry)}: es comestible, captura la caducidad de las existencias.`);
      return;
    }
    const missingCode = canBarcode && list.find((v) => v.codeMode === "fabricante" && !v.barcode.trim());
    if (missingCode) {
      setError(`${variantLabel(missingCode)}: escanea o escribe el código del fabricante, o elige otra opción.`);
      return;
    }
    if (photos.length === 0) {
      setError("Sube al menos una foto del producto (paso 3).");
      return;
    }
    const missingCost = canCost && list.find((v) => !(Number(v.cost) > 0));
    if (missingCost) {
      setError(hasVariants ? `${variantLabel(missingCost)}: captura el costo por pieza.` : "Captura el costo por pieza.");
      return;
    }
    const badAlert = tracksStock && list.find((v) => v.lowStockAlert.trim() && !/^\d+$/.test(v.lowStockAlert.trim()));
    if (badAlert) {
      setError(`${variantLabel(badAlert)}: la alerta de stock bajo es un número entero de piezas.`);
      return;
    }
    if (canCost && supplierChoice === NEW_SUPPLIER && !newSupplierName.trim()) {
      setError("Escribe el nombre del proveedor nuevo.");
      return;
    }

    const isNew = categoryId === NEW_CATEGORY;
    startTransition(async () => {
      try {
        const created = await createProductWithRecipe({
          employeeId,
          productName: name,
          variantProperties: savedProperties,
          type: prepared ? "RECETA" : "REVENTA_DIRECTA",
          photos,
          showOnline: !hideOnline,
          onlineDescription: description,
          brand: unit === "PET_SHOP" ? brand : "",
          allergenTags: asks("COMESTIBLE") ? allergens : [],
          tracksExpiration: comestible,
          keyPoints: unit === "PET_SHOP" ? keyPoints : [],
          chewLevel: asks("MORDIDA") && chewLevel ? chewLevel : null,
          dogSizes: asks("TAMANO_PERRO") ? dogSizes : [],
          condition: asks("CONDICION") && condition ? condition : null,
          conditionNote: asks("CONDICION") ? conditionNote : "",
          breedExamples: asks("MEDIDAS") ? breeds : [],
          categoryId: isNew ? undefined : categoryId,
          newCategoryName: isNew ? newCategory.name : undefined,
          newCategoryIcon: isNew && !newParent ? newCategory.icon || undefined : undefined,
          newCategoryBusinessUnit: isNew ? (unit ?? undefined) : undefined,
          newCategoryParentId: isNew && newParent ? newParent.id : undefined,
          newCategoryTraits: isNew && !(newParent && newCategory.sameAsParent) ? newCategory.traits : undefined,
          supplierId: canCost && supplierChoice && supplierChoice !== NEW_SUPPLIER ? supplierChoice : undefined,
          newSupplierName: canCost && supplierChoice === NEW_SUPPLIER ? newSupplierName : undefined,
          variants: list.map((v) => ({
            name: hasVariants ? variantName(v) : SINGLE_VARIANT_NAME,
            propertyValues: !hasVariants && singleSizeValue ? [singleSizeValue] : properties.length > 0 ? valuesOf(v) : undefined,
            price: Number(v.price) || 0,
            lines: prepared ? linesToInput(v.lines) : [],
            temperature: prepared ? v.temperature || undefined : undefined,
            sizeOz: prepared && v.sizeOz ? Number(v.sizeOz) : undefined,
            milkOptions: prepared ? modifierOptionsToInput(v.milkOptions) : [],
            extraOptions: prepared ? modifierOptionsToInput(v.extraOptions) : [],
            size: asks("TALLA") ? v.size || undefined : undefined,
            color: asks("COLOR") ? v.color || undefined : undefined,
            measures: asks("MEDIDAS")
              ? { neckCm: v.neckCm, chestCm: v.chestCm, backCm: v.backCm, weightMinKg: v.weightMinKg, weightMaxKg: v.weightMaxKg }
              : undefined,
            cost: canCost && v.cost.trim() ? Number(v.cost) : undefined,
            initialStock: tracksStock && v.initialStock.trim() ? Number(v.initialStock) : undefined,
            initialExpiration: comestible && v.initialExpiration ? v.initialExpiration : undefined,
            initialLot: comestible && v.initialLot.trim() ? v.initialLot : undefined,
            lowStockAlert: tracksStock && v.lowStockAlert.trim() ? Number(v.lowStockAlert) : undefined,
            storageLocation: tracksStock && v.storageLocation.trim() ? v.storageLocation : undefined,
            generateBarcode: canBarcode && v.codeMode === "generar",
            barcode: canBarcode && v.codeMode === "fabricante" ? v.barcode : undefined,
          })),
        });
        onSaved(created.id);
        notify("Producto creado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo crear el producto.");
      }
    });
  }

  const recipeProps = {
    ingredients,
    composedRecipes: ingredientOptions.composedRecipes,
    categories: ingredientOptions.categories,
    onIngredientCreated: (ingredient: IngredientOption) => setIngredients((prev) => [...prev, ingredient]),
    employeeId,
    targetFoodCostPercent,
  };

  const singleSizeInput = asks("TAMANO") && !prepared && (
    <div className="flex w-40 flex-col gap-1">
      <Label htmlFor="single-size">Tamaño (opcional)</Label>
      <Input
        id="single-size"
        maxLength={PROPERTY_VALUE_MAX}
        value={singleSize}
        onChange={(e) => setSingleSize(e.target.value)}
        placeholder="ej. Mediano"
      />
    </div>
  );

  function variantDetails(v: VariantDraft) {
    return (
      <>
        {(asks("TALLA") || asks("COLOR")) && properties.length === 0 && (
          <div className="flex flex-wrap gap-3">
            {asks("TALLA") && (
              <div className="flex w-28 flex-col gap-1">
                <Label htmlFor={`${v.key}-talla`}>Talla</Label>
                <Input id={`${v.key}-talla`} value={v.size} onChange={(e) => updateVariant(v.key, { size: e.target.value })} placeholder="ej. M" />
              </div>
            )}
            {asks("COLOR") && (
              <div className="flex w-40 flex-col gap-1">
                <Label htmlFor={`${v.key}-color`}>Color</Label>
                <Input id={`${v.key}-color`} value={v.color} onChange={(e) => updateVariant(v.key, { color: e.target.value })} placeholder="ej. Negro" />
              </div>
            )}
          </div>
        )}
        {!hasVariants && singleSizeInput}
        {asks("MEDIDAS") && (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Medidas (opcional)</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ["neckCm", "Cuello (cm)"],
                  ["chestCm", "Pecho (cm)"],
                  ["backCm", "Lomo (cm)"],
                  ["weightMinKg", "Peso mín. (kg)"],
                  ["weightMaxKg", "Peso máx. (kg)"],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="flex flex-col gap-1">
                  <Label htmlFor={`${v.key}-${field}`} className="text-xs">
                    {label}
                  </Label>
                  <Input
                    id={`${v.key}-${field}`}
                    inputMode="decimal"
                    value={v[field]}
                    onChange={(e) => updateVariant(v.key, { [field]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        )}
        {prepared && (
          <VariantFields
            idPrefix={v.key}
            productType="RECETA"
            recipeOnly
            name={v.name}
            onNameChange={() => {}}
            price={v.price}
            onPriceChange={() => {}}
            temperature={v.temperature}
            onTemperatureChange={(t) => updateVariant(v.key, { temperature: t })}
            sizeOz={v.sizeOz}
            onSizeOzChange={(t) => updateVariant(v.key, { sizeOz: t })}
            size=""
            onSizeChange={() => {}}
            color=""
            onColorChange={() => {}}
            note=""
            onNoteChange={() => {}}
            lines={v.lines}
            onLinesChange={(lines) => updateVariant(v.key, { lines })}
            milkOptions={v.milkOptions}
            onMilkOptionsChange={(o) => updateVariant(v.key, { milkOptions: o })}
            extraOptions={v.extraOptions}
            onExtraOptionsChange={(o) => updateVariant(v.key, { extraOptions: o })}
            {...recipeProps}
          />
        )}
      </>
    );
  }

  const anyCost = canCost && list.some((v) => Number(v.cost) > 0);

  return (
    <div className={cn(sectionContentClass, "mx-auto max-w-3xl pt-4")}>
      <div>
        <button type="button" onClick={onCancel} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Productos
        </button>
        <h1 className="mt-2 text-2xl font-semibold leading-8">Nuevo producto</h1>
        <p className="text-sm text-muted-foreground">Ve llenando cada paso; el siguiente se abre solo.</p>
      </div>

      {/* 1. Negocio */}
      <Step number={stepNumber("negocio")} title="¿De qué negocio es?">
        <div role="group" aria-label="Negocio" className="grid grid-cols-2 gap-3">
          {(["PET_SHOP", "CAFE"] as const).map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={unit === u}
              onClick={() => chooseUnit(u)}
              className={cn(
                "h-14 rounded-lg border border-border text-base font-medium",
                unit === u ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {BUSINESS_UNIT_LABELS[u]}
            </button>
          ))}
        </div>
      </Step>

      {/* 2. Categoría */}
      {unit && (
        <Step number={stepNumber("categoria")} title="Categoría" hint={`Solo las de ${BUSINESS_UNIT_LABELS[unit]}.`}>
          <div role="group" aria-label="Categoría" className="flex flex-wrap gap-2">
            {roots.map((c) => (
              <Chip key={c.id} pressed={activeRootId === c.id} onClick={() => setCategoryId(c.id)}>
                {c.name}
              </Chip>
            ))}
            <Chip pressed={categoryId === NEW_CATEGORY} onClick={() => setCategoryId(NEW_CATEGORY)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nueva categoría
            </Chip>
          </div>

          {activeRoot && children.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Subcategoría de {activeRoot.name} (opcional)</p>
              <div role="group" aria-label={`Subcategoría de ${activeRoot.name}`} className="flex flex-wrap gap-2">
                <Chip pressed={categoryId === activeRoot.id} onClick={() => setCategoryId(activeRoot.id)}>
                  Sin subcategoría
                </Chip>
                {children.map((c) => (
                  <Chip key={c.id} pressed={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {categoryId === NEW_CATEGORY && (
            <div className="flex flex-col gap-3 rounded-md border border-border p-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="new-category-name">Nombre de la categoría</Label>
                <Input
                  id="new-category-name"
                  value={newCategory.name}
                  onChange={(e) => setNewCategory((p) => ({ ...p, name: e.target.value }))}
                  placeholder={unit === "PET_SHOP" ? "ej. Camas" : "ej. Café frío"}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="new-category-parent">Dentro de</Label>
                <Select
                  id="new-category-parent"
                  value={newCategory.parentId}
                  onChange={(e) => setNewCategory((p) => ({ ...p, parentId: e.target.value }))}
                >
                  <option value="">Ninguna (categoría principal)</option>
                  {roots.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
              {newParent && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={newCategory.sameAsParent}
                    onChange={(e) => setNewCategory((p) => ({ ...p, sameAsParent: e.target.checked }))}
                  />
                  <span>Pide lo mismo que {newParent.name}</span>
                </label>
              )}
              {!(newParent && newCategory.sameAsParent) && (
                <TraitPicker
                  unit={unit}
                  value={newCategory.traits}
                  onChange={(t) => setNewCategory((p) => ({ ...p, traits: t }))}
                />
              )}
              {!newParent && (
                <CategoryIconPicker value={newCategory.icon} onChange={(icon) => setNewCategory((p) => ({ ...p, icon }))} />
              )}
            </div>
          )}

          {categoryReady && (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Esta categoría pide:</span> {traitsSummary(traits)}.
              {categoryId !== NEW_CATEGORY && " Se cambia con el lápiz de la categoría en Productos."}
            </p>
          )}
        </Step>
      )}

      {/* 3. Producto */}
      {unit && categoryReady && (
        <Step number={stepNumber("producto")} title="Producto">
          <div className="flex flex-col gap-1">
            <Label htmlFor="product-name">Nombre</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={unit === "PET_SHOP" ? "ej. Cama redonda acolchada" : "ej. Mocha"}
            />
          </div>
          {unit === "PET_SHOP" && <BrandInput id="product-brand" value={brand} onChange={setBrand} brands={brands} />}
          <div className="flex flex-col gap-1">
            <Label htmlFor="product-description">Descripción (opcional)</Label>
            <textarea
              id="product-description"
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={unit === "PET_SHOP" ? "Materiales, para qué mascota es, cómo se lava…" : "Cómo es, qué lleva…"}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            {unit === "PET_SHOP" && <p className="text-xs text-muted-foreground">Se muestra en la tienda en línea.</p>}
          </div>
          <MultiImageUpload
            id="product-photos"
            label="Fotos"
            value={photos}
            onChange={setPhotos}
            hint="Al menos una. Puedes elegir varias a la vez; arrastra o usa ◀ ▶ para ordenarlas: la primera es la principal (POS y tienda)."
          />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={hideOnline} onChange={(e) => setHideOnline(e.target.checked)} />
            <span>
              Ocultar en la tienda en línea
              <span className="block text-xs text-muted-foreground">Se vende en caja, pero no aparece en patadeperro.club. Lo puedes cambiar después.</span>
            </span>
          </label>

          {unit === "PET_SHOP" && (
            <TagInput
              id="product-key-points"
              phrases
              label={`Características (hasta ${KEY_POINTS_MAX}, opcional)`}
              value={keyPoints}
              onChange={(t) => setKeyPoints(t.slice(0, KEY_POINTS_MAX))}
              placeholder="ej. Lavable en lavadora — Enter para agregar"
              hint="Puntos clave que salen en la ficha de la tienda."
            />
          )}
          {asks("COMESTIBLE") && (
            <TagInput
              id="product-allergens"
              label="Ingredientes que pueden dar alergia (opcional)"
              value={allergens}
              onChange={setAllergens}
              suggestions={COMMON_ALLERGENS}
              placeholder="ej. pollo — Enter para agregar"
              hint="Si una mascota del cliente es alérgica a algo de aquí, caja muestra un aviso. Cada entrada de mercancía pedirá caducidad."
            />
          )}
          {asks("MORDIDA") && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="product-chew">Nivel de mordida (opcional)</Label>
              <Select id="product-chew" value={chewLevel} onChange={(e) => setChewLevel(e.target.value as ChewLevel | "")} className="max-w-xs">
                <option value="">Sin especificar</option>
                {CHEW_LEVELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label} — {c.hint}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {asks("TAMANO_PERRO") && (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-sm font-medium">Tamaño de perro (opcional)</legend>
              <div className="flex flex-wrap gap-2">
                {DOG_SIZES.map((d) => (
                  <Chip
                    key={d.value}
                    pressed={dogSizes.includes(d.value)}
                    onClick={() =>
                      setDogSizes((prev) => (prev.includes(d.value) ? prev.filter((x) => x !== d.value) : [...prev, d.value]))
                    }
                  >
                    {d.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
          )}
          {asks("CONDICION") && (
            <div className="flex flex-wrap gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="product-condition">Estado de la pieza</Label>
                <Select id="product-condition" value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition | "")}>
                  <option value="">Sin especificar</option>
                  {ITEM_CONDITIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex min-w-[14rem] flex-1 flex-col gap-1">
                <Label htmlFor="product-condition-note">Nota del estado (opcional)</Label>
                <Input
                  id="product-condition-note"
                  maxLength={200}
                  value={conditionNote}
                  onChange={(e) => setConditionNote(e.target.value)}
                  placeholder="ej. Detalle mínimo en la manga"
                />
              </div>
            </div>
          )}
          {asks("MEDIDAS") && (
            <TagInput
              id="product-breeds"
              phrases
              label="Razas de ejemplo (opcional)"
              value={breeds}
              onChange={setBreeds}
              placeholder="ej. Chihuahua — Enter para agregar"
              hint="A qué razas les suele quedar."
            />
          )}

          <p className="-mb-2 text-sm font-medium">¿Tiene variantes?</p>
          <SegmentedControl
            label="¿Tiene variantes?"
            options={[
              { value: "no", label: "No, es uno solo" },
              { value: "si", label: prepared ? "Sí (tamaños, temperaturas)" : "Sí (color, tamaño, aroma…)" },
            ]}
            value={hasVariants ? "si" : "no"}
            onChange={(v) => setHasVariants(v === "si")}
          />

          {hasVariants ? (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/30 p-3">
              {!prepared && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-medium">¿En qué cambian? (hasta {PROPERTIES_MAX})</legend>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Propiedades de las variantes">
                    {[...new Set([...PROPERTY_SUGGESTIONS, ...properties])].map((p) => {
                      const on = properties.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={on}
                          disabled={!on && properties.length >= PROPERTIES_MAX}
                          onClick={() => toggleProperty(p)}
                          className={cn(
                            "min-h-9 rounded-full border px-3 text-sm disabled:opacity-40",
                            on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
                          )}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                  {properties.length < PROPERTIES_MAX && (
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="otra-propiedad" className="text-xs">
                          Otra
                        </Label>
                        <Input
                          id="otra-propiedad"
                          className="h-9 w-40"
                          maxLength={PROPERTY_NAME_MAX}
                          placeholder="ej. Diseño"
                          value={customProperty}
                          onChange={(e) => setCustomProperty(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              const [p] = normalizeProperties([customProperty]);
                              if (p && !properties.includes(p)) toggleProperty(p);
                              setCustomProperty("");
                            }
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9"
                        disabled={!customProperty.trim()}
                        onClick={() => {
                          const [p] = normalizeProperties([customProperty]);
                          if (p && !properties.includes(p)) toggleProperty(p);
                          setCustomProperty("");
                        }}
                      >
                        Agregar
                      </Button>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {properties.length === 0
                      ? "Sin propiedades, cada variante lleva un nombre libre."
                      : `Cada variante captura su ${properties.map((p) => p.toLowerCase()).join(" y ")}; su nombre se arma solo.`}
                  </p>
                </fieldset>
              )}
              <p className="text-sm font-medium">Variantes</p>
              {variants.map((v, index) => (
                <div key={v.key} className="flex flex-col gap-3 rounded-md border border-border bg-background p-3">
                  <div className="flex items-end gap-2">
                    {properties.length > 0 ? (
                      <div className="flex flex-1 flex-col gap-1">
                        <p className="text-sm font-medium">
                          Variante {index + 1}
                          {variantName(v) && <span className="font-normal text-muted-foreground"> · {variantName(v)}</span>}
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {properties.map((p, i) => (
                            <div key={p} className="flex min-w-28 flex-1 flex-col gap-1">
                              <Label htmlFor={`${v.key}-prop-${i}`}>{p}</Label>
                              <Input
                                id={`${v.key}-prop-${i}`}
                                maxLength={PROPERTY_VALUE_MAX}
                                value={v.propertyValues[i] ?? ""}
                                onChange={(e) => {
                                  const next = valuesOf(v);
                                  next[i] = e.target.value;
                                  updateVariant(v.key, { propertyValues: next });
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                    <div className="flex flex-1 flex-col gap-1">
                      <Label htmlFor={`${v.key}-name`}>Variante {index + 1}</Label>
                      <Input
                        id={`${v.key}-name`}
                        value={v.name}
                        onChange={(e) => updateVariant(v.key, { name: e.target.value })}
                        placeholder={prepared ? "ej. Grande" : "ej. Edición especial"}
                      />
                    </div>
                    )}
                    {variants.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setVariants((prev) => prev.filter((x) => x.key !== v.key))}
                      >
                        Quitar
                      </Button>
                    )}
                  </div>
                  {variantDetails(v)}
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                onClick={() => setVariants((prev) => [...prev, blankVariant(randomId(), [emptyLine()])])}
              >
                + Agregar variante
              </Button>
            </div>
          ) : (
            (asks("TALLA") || asks("COLOR") || asks("MEDIDAS") || asks("TAMANO") || prepared) && (
              <div className="flex flex-col gap-3">{variantDetails(variants[0])}</div>
            )
          )}
        </Step>
      )}

      {/* 4. Costo y precio */}
      {productReady && (
        <Step
          number={stepNumber("precio")}
          title={prepared || canCost ? "Costo y precio" : "Precio"}
          hint={
            prepared
              ? "El costo sale de la receta."
              : canCost
                ? "Costo por pieza (lo que te cuesta a ti) y precio de venta."
                : "En Cafetería, el costo de lo que no se prepara no se lleva por pieza."
          }
        >
          <div className="flex flex-col gap-3">
            {list.map((v) => {
              const price = Number(v.price) || 0;
              const cost = prepared ? computeLinesCost(v.lines, ingredients, ingredientOptions.composedRecipes) : Number(v.cost) || 0;
              const suggested = prepared && cost > 0 ? cost / (targetFoodCostPercent / 100) : 0;
              const margin = price > 0 && cost > 0 ? Math.round(((price - cost) / price) * 100) : null;
              return (
                <div key={v.key} className="flex flex-wrap items-end gap-3">
                  {hasVariants && <p className="w-full text-sm font-medium">{variantLabel(v)}</p>}
                  {canCost && (
                    <div className="flex w-32 flex-col gap-1">
                      <Label htmlFor={`${v.key}-cost`}>Costo</Label>
                      <Input
                        id={`${v.key}-cost`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.5"
                        placeholder="0"
                        value={v.cost}
                        onChange={(e) => updateVariant(v.key, { cost: e.target.value })}
                      />
                    </div>
                  )}
                  {prepared && (
                    <p className="pb-2 text-sm">
                      Costo de receta: <span className="font-medium">{formatCurrency(cost)}</span>
                    </p>
                  )}
                  <div className="flex w-32 flex-col gap-1">
                    <Label htmlFor={`${v.key}-price`}>Precio</Label>
                    <Input
                      id={`${v.key}-price`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.5"
                      placeholder="0"
                      value={v.price}
                      onChange={(e) => updateVariant(v.key, { price: e.target.value })}
                    />
                  </div>
                  {suggested > 0 && (
                    <Button type="button" variant="outline" size="sm" className="mb-1" onClick={() => updateVariant(v.key, { price: suggested.toFixed(2) })}>
                      Usar sugerido ({formatCurrency(suggested)})
                    </Button>
                  )}
                  {margin !== null && (
                    <p className={cn("pb-2 text-sm", margin < 0 ? "text-destructive" : "text-muted-foreground")}>Margen {margin}%</p>
                  )}
                </div>
              );
            })}
          </div>
          {anyCost && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="product-supplier">Proveedor (opcional)</Label>
                <Select id="product-supplier" value={supplierChoice} onChange={(e) => setSupplierChoice(e.target.value)}>
                  <option value="">Sin proveedor</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value={NEW_SUPPLIER}>+ Proveedor nuevo</option>
                </Select>
              </div>
              {supplierChoice === NEW_SUPPLIER && (
                <div className="flex min-w-[14rem] flex-1 flex-col gap-1">
                  <Label htmlFor="product-new-supplier">Nombre del proveedor</Label>
                  <Input id="product-new-supplier" value={newSupplierName} onChange={(e) => setNewSupplierName(e.target.value)} />
                </div>
              )}
            </div>
          )}
        </Step>
      )}

      {/* 5. Existencias */}
      {pricesReady && tracksStock && (
        <Step
          number={stepNumber("existencias")}
          title="Existencias"
          hint="Piezas que tienes hoy, a partir de cuántas avisar de stock bajo (sale en Inventario y en Administración) y dónde se guarda. Las siguientes entradas, en el producto o en Compras."
        >
          <div className="flex flex-col gap-3">
            {list.map((v) => (
              <div key={v.key} className="flex flex-wrap items-end gap-3">
                <div className="flex w-36 flex-col gap-1">
                  <Label htmlFor={`${v.key}-stock`}>{hasVariants ? variantLabel(v) : "Piezas"}</Label>
                  <Input
                    id={`${v.key}-stock`}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={v.initialStock}
                    onChange={(e) => updateVariant(v.key, { initialStock: e.target.value })}
                  />
                </div>
                {asks("COMESTIBLE") && Number(v.initialStock) > 0 && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${v.key}-expiration`}>Caducidad</Label>
                    <Input
                      id={`${v.key}-expiration`}
                      type="date"
                      value={v.initialExpiration}
                      onChange={(e) => updateVariant(v.key, { initialExpiration: e.target.value })}
                    />
                  </div>
                )}
                {asks("COMESTIBLE") && Number(v.initialStock) > 0 && (
                  <div className="flex w-36 flex-col gap-1">
                    <Label htmlFor={`${v.key}-lot`}>Lote (opcional)</Label>
                    <Input
                      id={`${v.key}-lot`}
                      maxLength={LOT_NUMBER_MAX}
                      autoComplete="off"
                      value={v.initialLot}
                      onChange={(e) => updateVariant(v.key, { initialLot: e.target.value })}
                    />
                  </div>
                )}
                <div className="flex w-40 flex-col gap-1">
                  <Label htmlFor={`${v.key}-low-stock`}>Avisar cuando queden (opcional)</Label>
                  <Input
                    id={`${v.key}-low-stock`}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    placeholder="ej. 2"
                    value={v.lowStockAlert}
                    onChange={(e) => updateVariant(v.key, { lowStockAlert: e.target.value })}
                  />
                </div>
                <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
                  <Label htmlFor={`${v.key}-location`}>Ubicación en almacén (opcional)</Label>
                  <Input
                    id={`${v.key}-location`}
                    maxLength={STORAGE_LOCATION_MAX}
                    placeholder="ej. Estante B2"
                    value={v.storageLocation}
                    onChange={(e) => updateVariant(v.key, { storageLocation: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
        </Step>
      )}

      {/* 6. Código de barras */}
      {pricesReady && canBarcode && (
        <Step number={stepNumber("codigo")} title="Código de barras" hint="Escanearlo en caja agrega el producto a la cuenta.">
          <div className="flex flex-col gap-4">
            {list.map((v) => (
              <div key={v.key} className="flex flex-col gap-2">
                {hasVariants && <p className="text-sm font-medium">{variantLabel(v)}</p>}
                <SegmentedControl
                  label={hasVariants ? `Código de ${variantLabel(v)}` : "Código del producto"}
                  options={[
                    { value: "generar", label: "Crear uno" },
                    { value: "fabricante", label: "Usar el del producto" },
                    { value: "ninguno", label: "Sin código" },
                  ]}
                  value={v.codeMode}
                  onChange={(mode) => updateVariant(v.key, { codeMode: mode })}
                />
                {v.codeMode === "fabricante" && (
                  <div className="flex max-w-xs flex-col gap-1">
                    <Label htmlFor={`${v.key}-barcode`}>Código del fabricante</Label>
                    <Input
                      id={`${v.key}-barcode`}
                      inputMode="numeric"
                      autoComplete="off"
                      value={v.barcode}
                      onChange={(e) => updateVariant(v.key, { barcode: e.target.value })}
                      placeholder="Escanéalo o escríbelo"
                    />
                  </div>
                )}
                {v.codeMode === "generar" && (
                  <p className="text-xs text-muted-foreground">Se crea un código interno al guardar; luego puedes imprimir su etiqueta.</p>
                )}
              </div>
            ))}
          </div>
        </Step>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {pricesReady && (
          <Button onClick={handleSubmit} disabled={isPending} className="h-11">
            {isPending ? "Guardando..." : "Crear producto"}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending} className="h-11">
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function Step({ number, title, hint, children }: { number: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start gap-3 space-y-0">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
        >
          {number}
        </span>
        <div className="flex flex-col gap-0.5">
          <CardTitle as="h2" className="text-base">
            <span className="sr-only">Paso {number}: </span>
            {title}
          </CardTitle>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-4 text-sm",
        pressed ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}

// Casillas de lo que pide una categoría (alta de categoría y Editar categoría).
export function TraitPicker({
  unit,
  value,
  onChange,
}: {
  unit: BusinessUnit;
  value: ProductTrait[];
  onChange: (traits: ProductTrait[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">¿Qué pide al dar de alta un producto?</legend>
      {traitsForUnit(unit).map((t) => (
        <label key={t.value} className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={value.includes(t.value)}
            onChange={(e) => onChange(e.target.checked ? [...value, t.value] : value.filter((x) => x !== t.value))}
          />
          <span>
            <span className="font-medium">{t.label}</span>
            <span className="block text-muted-foreground">{t.hint}</span>
          </span>
        </label>
      ))}
      <p className="text-xs text-muted-foreground">Nombre, descripción, fotos, precio y código se piden siempre.</p>
    </fieldset>
  );
}
