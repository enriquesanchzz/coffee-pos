"use client";

import { sectionContentClass } from "@/components/layout/module-classes";
import { cn } from "@/lib/utils";
import { useState, useTransition } from "react";
import type { UnitOfMeasure, VariantTemperature } from "@prisma/client";
import type { VariantRecipeDetail, IngredientOption, ComposedRecipeOption, ModifierOptionDetail, IngredientCategoryOption } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { updateVariantRecipe as updateVariantRecipeAction, type RecipeLineInput } from "@/actions/recipes";
import { type LineDraft } from "./recipe-lines-editor";
import { modifierOptionsToInput, type ModifierOptionDraft } from "./modifier-options-editor";
import { VariantFields } from "./variant-fields";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { ImageUpload } from "@/components/ui/image-upload";
import { TagInput } from "@/components/ui/tag-input";
import { COMMON_ALLERGENS } from "@/lib/allergens";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TEXTAREA_CLASS } from "@/components/configuracion/reminder-settings-form";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const updateVariantRecipe = withActionErrors(updateVariantRecipeAction);

// key = line.id (el id real de RecipeIngredient, ya estable/único) en vez de
// crypto.randomUUID() — useState corre en SSR y al hidratar, un valor
// aleatorio ahí produciría un key distinto en cada corrida y rompería la
// hidratación (ver misma nota en recipe-lines-editor.tsx).
function linesFromDetail(detail: VariantRecipeDetail): LineDraft[] {
  return detail.lines.map((line) => ({
    key: line.id,
    ref: line.ingredientId ? `ingredient:${line.ingredientId}` : `composed:${line.composedRecipeId}`,
    quantity: String(line.quantity),
    unit: line.unit as UnitOfMeasure,
  }));
}

function optionsFromDetail(options: ModifierOptionDetail[]): ModifierOptionDraft[] {
  return options.map((o) => ({
    key: o.id,
    ingredientId: o.ingredientId ?? "",
    quantity: String(o.quantity ?? 1),
    priceDelta: String(o.priceDelta),
  }));
}

export function EditRecipeForm({
  detail,
  ingredientOptions,
  employeeId,
  targetFoodCostPercent,
  onSaved,
  photosManagedElsewhere = false,
}: {
  // Pet Shop: las fotos (galería) se editan en la ficha del producto
  // (PetProductTools), no aquí; este formulario no las toca.
  photosManagedElsewhere?: boolean;
  detail: VariantRecipeDetail;
  ingredientOptions: {
    ingredients: IngredientOption[];
    composedRecipes: ComposedRecipeOption[];
    categories: IngredientCategoryOption[];
  };
  employeeId: string;
  targetFoodCostPercent: number;
  onSaved: () => void;
}) {
  const [name, setName] = useState(detail.variantName);
  const [imageUrl, setImageUrl] = useState(detail.productImageUrl ?? "");
  const [allergenTags, setAllergenTags] = useState(detail.productAllergenTags);
  const isPetShop = detail.productBusinessUnit === "PET_SHOP";
  const [reminderDays, setReminderDays] = useState(detail.productReminderDays !== null ? String(detail.productReminderDays) : "");
  const [reminderMessage, setReminderMessage] = useState(detail.productReminderMessage ?? "");
  const [price, setPrice] = useState(String(detail.price));
  const [isActive, setIsActive] = useState(detail.isActive);
  const [temperature, setTemperature] = useState<VariantTemperature | "">(detail.temperature ?? "");
  const [sizeOz, setSizeOz] = useState(detail.sizeOz !== null ? String(detail.sizeOz) : "");
  const [size, setSize] = useState(detail.size ?? "");
  const [color, setColor] = useState(detail.color ?? "");
  const [note, setNote] = useState(detail.note ?? "");
  const properties = detail.productVariantProperties;
  const [propertyValues, setPropertyValues] = useState<string[]>(properties.map((_, i) => detail.propertyValues[i] ?? ""));
  const [lines, setLines] = useState<LineDraft[]>(linesFromDetail(detail));
  const [milkOptions, setMilkOptions] = useState<ModifierOptionDraft[]>(optionsFromDetail(detail.milkOptions));
  const [extraOptions, setExtraOptions] = useState<ModifierOptionDraft[]>(optionsFromDetail(detail.extraOptions));
  const [ingredients, setIngredients] = useState(ingredientOptions.ingredients);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  function handleSubmit() {
    setError(null);

    const lineInputs: RecipeLineInput[] = lines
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

    startTransition(async () => {
      try {
        await updateVariantRecipe({
          employeeId,
          variantId: detail.variantId,
          name,
          price: Number(price) || 0,
          isActive,
          lines: lineInputs,
          imageUrl: photosManagedElsewhere ? undefined : imageUrl,
          allergenTags,
          ...(isPetShop
            ? {
                reminderDays: reminderDays.trim() === "" ? null : Number(reminderDays),
                reminderMessage: reminderMessage.trim() || null,
              }
            : {}),
          temperature: temperature || undefined,
          sizeOz: sizeOz ? Number(sizeOz) : undefined,
          milkOptions: modifierOptionsToInput(milkOptions),
          extraOptions: modifierOptionsToInput(extraOptions),
          size: size || undefined,
          color: color || undefined,
          note: note || undefined,
          propertyValues: properties.length > 0 ? propertyValues : undefined,
        });
        onSaved();
        notify("Cambios guardados.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar la receta.");
      }
    });
  }

  return (
    <div className={cn(sectionContentClass, "p-0 md:px-0")}>
      <div>
        <h1 className="text-2xl font-semibold leading-8">
          Editar producto — {detail.productName} {detail.variantName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {detail.categoryName}
          {detail.activeVersionNumber !== null && ` · versión activa actual: v${detail.activeVersionNumber}`}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Variante</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {photosManagedElsewhere ? (
            <p className="text-sm text-muted-foreground">
              Las fotos y la descripción se editan en el producto (regresa a él: “Fotos y tienda en línea”).
            </p>
          ) : (
            <ImageUpload id="product-image" label="Foto del producto (opcional)" value={imageUrl} onChange={setImageUrl} />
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
          {isPetShop && (
            <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
              <legend className="px-1 text-sm font-medium">Recordatorio por WhatsApp (opcional)</legend>
              <p className="text-xs text-muted-foreground">
                Vacío = el general de Clientes → Mensajes. Aplica a todas las variantes.
              </p>
              <div className="flex max-w-xs flex-col gap-1">
                <Label htmlFor="product-reminder-days">Días después de la compra</Label>
                <Input
                  id="product-reminder-days"
                  type="number"
                  min="0"
                  max="365"
                  step="1"
                  placeholder="el general"
                  value={reminderDays}
                  onChange={(e) => setReminderDays(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">0 = nunca recordar este producto.</p>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="product-reminder-message">Mensaje propio</Label>
                <textarea
                  id="product-reminder-message"
                  className={TEXTAREA_CLASS}
                  maxLength={500}
                  placeholder="el general"
                  value={reminderMessage}
                  onChange={(e) => setReminderMessage(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Puedes usar {"{cliente} {negocio} {productos} {mascota}"}; {"{productos}"} = el nombre de este producto.
                </p>
              </div>
            </fieldset>
          )}

          <VariantFields
            idPrefix="variant"
            productType={detail.productType}
            name={name}
            onNameChange={setName}
            price={price}
            onPriceChange={setPrice}
            temperature={temperature}
            onTemperatureChange={setTemperature}
            sizeOz={sizeOz}
            onSizeOzChange={setSizeOz}
            size={size}
            onSizeChange={setSize}
            color={color}
            onColorChange={setColor}
            note={note}
            onNoteChange={setNote}
            properties={properties}
            propertyValues={propertyValues}
            onPropertyValuesChange={setPropertyValues}
            lines={lines}
            onLinesChange={setLines}
            milkOptions={milkOptions}
            onMilkOptionsChange={setMilkOptions}
            extraOptions={extraOptions}
            onExtraOptionsChange={setExtraOptions}
            ingredients={ingredients}
            composedRecipes={ingredientOptions.composedRecipes}
            categories={ingredientOptions.categories}
            onIngredientCreated={(ingredient) => setIngredients((prev) => [...prev, ingredient])}
            employeeId={employeeId}
            targetFoodCostPercent={targetFoodCostPercent}
          />

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Variante activa (disponible para vender)
          </label>
        </CardContent>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Button onClick={handleSubmit} disabled={isPending}>
        {isPending ? "Guardando..." : "Guardar cambios"}
      </Button>
    </div>
  );
}
