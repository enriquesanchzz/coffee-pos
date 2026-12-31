"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { useFocusTrap } from "@/components/ui/use-focus-trap";
import { cn, formatCurrency, posAccentClass, unitLabel } from "@/lib/utils";
import {
  resolveProductVariant,
  type CatalogModifierOption,
  type CatalogProduct,
  type ExtraIngredientOption,
  type VariantTemperature,
} from "@/lib/catalog";
import { lineCap, useCartStore, type AddLineInput, type CartExtraIngredient, type CartLine } from "./cart-store";
import {
  carryModifierSelection,
  defaultModifierSelection,
  selectionFromLine,
  type ModifierSelection,
} from "./modifier-selection";
import { variantLabel } from "@/lib/variant-label";
import { chooseGroupLabel, isDrinkProduct, isTypingTarget, notesPlaceholder } from "@/lib/pos-quick";

const temperatureLabels: Record<VariantTemperature, string> = {
  CALIENTE: "Caliente",
  FRIO: "Frío",
  FRAPPE: "Frappé",
};

// Notas por producto: cortas, se imprimen/leen en barra (QA-014).
const NOTES_MAX = 140;
// Dosis máximas de un mismo extra por producto (QA-018).
const MAX_EXTRA_DOSES = 10;

// Opciones de un producto (tamaño, temperatura, sabor, leche, extras, nota).
// Ocupa el lugar del catálogo, con la cuenta a la vista; en celular, toda la
// pantalla. Con `line` cambia esa línea de la cuenta en vez de agregar.
// Se monta al abrir (con `key`), así que el estado inicial sale de las props.
export function ProductOptions({
  product,
  line,
  extraIngredientOptions,
  onClose,
  onSubmit,
}: {
  product: CatalogProduct;
  line: CartLine | null;
  extraIngredientOptions: ExtraIngredientOption[];
  onClose: () => void;
  onSubmit: (input: AddLineInput) => void;
}) {
  const first = product.variants.find((v) => v.id === line?.productVariantId) ?? product.variants[0] ?? null;
  const [sizeLabel, setSizeLabel] = useState<string | null>(first?.sizeLabel ?? null);
  const [temperature, setTemperature] = useState<VariantTemperature | null>(first?.temperature ?? null);
  // Variante a la que pertenecen los ids de `selected`: al pasar por una
  // combinación no disponible se conserva la anterior.
  const [selectionVariant, setSelectionVariant] = useState(first);
  // Por groupId: set de modifierOptionId seleccionados. Leche base
  // preseleccionada — ver defaultModifierSelection.
  const [selected, setSelected] = useState<ModifierSelection>(() =>
    line
      ? selectionFromLine(first?.modifierGroups ?? [], line.modifiers)
      : defaultModifierSelection(first?.modifierGroups ?? [])
  );
  const [notes, setNotes] = useState(line?.notes ?? "");
  const [extras, setExtras] = useState<CartExtraIngredient[]>(line?.extraIngredients ?? []);
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);
  // La cuenta sigue a la vista: si ahí cambian la cantidad de la línea, es
  // la que vale.
  const lineQuantity = line?.quantity;
  useEffect(() => {
    if (lineQuantity !== undefined) setQuantity(lineQuantity);
  }, [lineQuantity]);

  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Celular: tapa toda la pantalla, así que lo de atrás queda inerte.
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setFullScreen(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useFocusTrap(panelRef, fullScreen);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // Esc es de quien esté encima (otro diálogo) o de un campo de la cuenta.
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'));
      if (dialogs.some((d) => d !== panel)) return;
      if (isTypingTarget(e.target) && !panel?.contains(e.target as Node)) return;
      e.stopPropagation();
      onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, []);

  // Ejes disponibles, derivados de las variantes del producto — tamaño
  // viene del nombre de la variante, temperatura de
  // ProductVariant.temperature (campo real, ver lib/catalog.ts).
  const sizes = useMemo(
    () => Array.from(new Set(product.variants.flatMap((v) => (v.sizeLabel ? [v.sizeLabel] : [])))),
    [product]
  );
  const temperatures = useMemo(
    () => Array.from(new Set(product.variants.flatMap((v) => (v.temperature ? [v.temperature] : [])))),
    [product]
  );
  const variant = resolveProductVariant(product, sizeLabel, temperature);

  // Al cambiar de tamaño o temperatura cambia la variante y, con ella, los
  // ids de sus modificadores: la selección se pasa por nombre (H1).
  function pickVariant(size: string | null, temp: VariantTemperature | null) {
    setSizeLabel(size);
    setTemperature(temp);
    const next = resolveProductVariant(product, size, temp);
    if (!next || next.id === selectionVariant?.id) return;
    setSelected((prev) => carryModifierSelection(selectionVariant?.modifierGroups ?? [], prev, next.modifierGroups));
    setSelectionVariant(next);
  }

  const temperaturePrices = temperatures.map((t) => resolveProductVariant(product, sizeLabel, t)?.price);
  // El precio va en el tamaño; en la temperatura, solo si también lo cambia.
  const showTemperaturePrice = new Set(temperaturePrices.filter((p) => p !== undefined)).size > 1;

  const missing = variant?.modifierGroups.find((g) => g.isRequired && (selected[g.id]?.size ?? 0) === 0);

  // Piezas que todavía se pueden poner en esta línea: las existentes menos
  // las que ya lleva la cuenta en otras líneas.
  const inOtherLines = useCartStore((s) =>
    s.lines
      .filter((l) => l.productVariantId === variant?.id && l.lineId !== line?.lineId)
      .reduce((n, l) => n + l.quantity, 0)
  );
  const stock = variant?.stock ?? null;
  const cap = lineCap({ maxQuantity: stock === null ? null : stock - inOtherLines });
  const pieces = Math.min(quantity, Math.max(1, cap));

  // Extras curados (Inventario → "Se vende como extra"): cada toque suma
  // una dosis estándar (1 shot, 1 pump); máximo 10 dosis por extra.
  function doseOf(option: ExtraIngredientOption) {
    return option.standardDoseQuantity ?? 1;
  }
  function addQuickExtra(option: ExtraIngredientOption) {
    const dose = doseOf(option);
    setExtras((prev) => {
      const current = prev.find((e) => e.ingredientId === option.id);
      const total = Math.min((current?.quantity ?? 0) + dose, dose * MAX_EXTRA_DOSES);
      const next: CartExtraIngredient = {
        ingredientId: option.id,
        name: option.name,
        quantity: total,
        unit: option.standardDoseUnit ?? option.baseUnit,
        // Vista previa — actions/pos.ts recalcula el precio real
        // (unitPrice ya viene por unidad de dosis estándar).
        priceDelta: Math.round(total * option.unitPrice * 100) / 100,
      };
      return current ? prev.map((e) => (e.ingredientId === option.id ? next : e)) : [...prev, next];
    });
  }

  function toggleOption(groupId: string, option: CatalogModifierOption, allowMultiple: boolean) {
    setSelected((prev) => {
      const current = new Set(prev[groupId] ?? []);
      if (allowMultiple) {
        if (current.has(option.id)) current.delete(option.id);
        else current.add(option.id);
      } else {
        // Opción única (ej. Tipo de leche): se comporta como radio, no se
        // puede quedar sin ninguna elegida (QA-019).
        current.clear();
        current.add(option.id);
      }
      return { ...prev, [groupId]: current };
    });
  }

  const selectedOptions: CatalogModifierOption[] = variant
    ? variant.modifierGroups.flatMap((g) => g.options.filter((o) => selected[g.id]?.has(o.id)))
    : [];

  const unitPrice =
    (variant?.price ?? 0) +
    selectedOptions.reduce((sum, o) => sum + o.priceDelta, 0) +
    extras.reduce((sum, e) => sum + e.priceDelta, 0);
  const total = Math.round(unitPrice * pieces * 100) / 100;

  const blocked = !variant
    ? "No disponible"
    : missing
      ? chooseGroupLabel(missing.name)
      : cap <= 0
        ? stock !== null && stock > 0
          ? "Ya no quedan más"
          : "Sin stock"
        : null;

  function submit() {
    if (!variant || blocked) return;
    onSubmit({
      productVariantId: variant.id,
      productName: product.name,
      variantName: variantLabel(variant.name, variant.temperature),
      imageUrl: product.imageUrl,
      unitBasePrice: variant.price,
      modifiers: selectedOptions.map((o) => ({
        modifierOptionId: o.id,
        name: o.name,
        priceDelta: o.priceDelta,
      })),
      extraIngredients: extras,
      notes: notes.trim(),
      quantity: pieces,
      businessUnit: product.businessUnit,
      maxQuantity: variant.stock,
    });
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={fullScreen || undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="fixed inset-0 z-[42] flex h-dvh flex-col bg-background outline-none md:absolute md:z-10 md:h-full"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4 pt-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label={line ? "Volver sin cambiar" : "Volver al catálogo"}
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 id={titleId} className="min-w-0 break-words text-2xl font-semibold leading-7">
            {product.name}
          </h2>
        </div>

        {sizes.length > 1 && (
          <OptionGroup label="Tamaño">
            {sizes.map((size) => {
              const price = resolveProductVariant(product, size, temperature)?.price;
              return (
                <OptionButton
                  key={size}
                  label={size}
                  detail={price === undefined ? undefined : formatCurrency(price)}
                  selected={sizeLabel === size}
                  onClick={() => pickVariant(size, temperature)}
                />
              );
            })}
          </OptionGroup>
        )}

        {temperatures.length > 1 && (
          <OptionGroup label="Temperatura">
            {temperatures.map((temp, i) => {
              const price = temperaturePrices[i];
              return (
                <OptionButton
                  key={temp}
                  label={temperatureLabels[temp]}
                  detail={showTemperaturePrice && price !== undefined ? formatCurrency(price) : undefined}
                  selected={temperature === temp}
                  onClick={() => pickVariant(sizeLabel, temp)}
                />
              );
            })}
          </OptionGroup>
        )}

        {!variant && (sizes.length > 0 || temperatures.length > 0) && (
          <Alert variant="error">Esta combinación no está disponible.</Alert>
        )}

        {variant?.modifierGroups.map((group) => (
          <OptionGroup
            key={group.id}
            label={group.name}
            hint={
              group.isRequired && (selected[group.id]?.size ?? 0) === 0
                ? group.allowMultiple
                  ? "Elige al menos uno"
                  : "Elige uno"
                : undefined
            }
          >
            {group.options.map((option) => (
              <OptionButton
                key={option.id}
                label={option.name}
                detail={option.priceDelta !== 0 ? `+${formatCurrency(option.priceDelta)}` : undefined}
                selected={selected[group.id]?.has(option.id) ?? false}
                onClick={() => toggleOption(group.id, option, group.allowMultiple)}
              />
            ))}
          </OptionGroup>
        ))}

        {!product.isRetail && extraIngredientOptions.length > 0 && (
          <div>
            <OptionGroup label="Extras" testId="extras-rapidos">
              {extraIngredientOptions.map((option) => {
                const added = extras.find((e) => e.ingredientId === option.id);
                const doses = added ? Math.round(added.quantity / doseOf(option)) : 0;
                return (
                  <OptionButton
                    key={option.id}
                    label={doses > 1 ? `${option.name} ×${doses}` : option.name}
                    ariaLabel={`Agregar ${option.name}${doses > 0 ? ` (llevas ${doses})` : ""}`}
                    detail={`+${formatCurrency(option.unitPrice)}`}
                    selected={doses > 0}
                    disabled={doses >= MAX_EXTRA_DOSES}
                    onClick={() => addQuickExtra(option)}
                  />
                );
              })}
            </OptionGroup>

            {extras.length > 0 && (
              <ul className="mt-2 flex flex-col">
                {extras.map((extra) => (
                  <li key={extra.ingredientId} className="flex items-center justify-between gap-2 text-base">
                    <span>
                      {extra.name} · {extra.quantity} {unitLabel(extra.unit)}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">+{formatCurrency(extra.priceDelta)}</span>
                      <button
                        type="button"
                        onClick={() => setExtras((prev) => prev.filter((e) => e.ingredientId !== extra.ingredientId))}
                        aria-label={`Quitar ${extra.name}`}
                        className="min-h-11 rounded-xl px-2 font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        Quitar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label htmlFor="item-notes" className="text-base font-semibold">
            {isDrinkProduct(product) ? "Nota para barra" : "Nota"}
          </label>
          <Input
            id="item-notes"
            className="h-12 rounded-2xl bg-card px-4 text-base"
            placeholder={`Opcional. ${notesPlaceholder(product)}`}
            maxLength={NOTES_MAX}
            autoComplete="off"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          {/* Solo cerca del límite: el campo deja de aceptar letras. */}
          {notes.length >= NOTES_MAX - 20 && (
            <p className="text-right text-sm text-muted-foreground" role="status">
              {notes.length}/{NOTES_MAX}
            </p>
          )}
        </div>
      </div>

      <div
        data-testid="pie-producto"
        className="flex flex-shrink-0 items-center gap-3 border-t border-border px-4 pb-4 pt-3 lg:px-6"
      >
        <QuantityStepper
          value={pieces}
          max={Math.max(1, cap)}
          itemName={product.name}
          onDecrement={() => setQuantity(pieces - 1)}
          onIncrement={() => setQuantity(pieces + 1)}
        />
        <Button
          className={cn("h-16 min-w-0 flex-1 gap-0 whitespace-normal rounded-2xl px-3 text-lg leading-6", posAccentClass)}
          onClick={submit}
          disabled={blocked !== null}
        >
          {blocked ?? (
            <>
              {line ? "Guardar" : "Agregar"}&nbsp;
              <span className="tabular-nums" data-testid="total-producto">
                {formatCurrency(total)}
              </span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function OptionGroup({
  label,
  hint,
  testId,
  children,
}: {
  label: string;
  hint?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} data-testid={testId}>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-2.5 text-base font-semibold">
        <span id={id}>{label}</span>
        {hint && <span className="text-sm font-medium text-warning">{hint}</span>}
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">{children}</div>
    </div>
  );
}

// Una opción con su precio o costo extra debajo. El nombre accesible es solo
// la opción; el precio va como descripción.
function OptionButton({
  label,
  ariaLabel,
  detail,
  selected,
  disabled,
  onClick,
}: {
  label: string;
  ariaLabel?: string;
  detail?: string;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const detailId = useId();
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={ariaLabel ?? label}
      aria-describedby={detail ? detailId : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-16 min-w-0 flex-col items-center justify-center rounded-2xl border px-1.5 py-1.5 text-base font-semibold leading-5 transition-colors motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
      )}
    >
      <span className="max-w-full break-words">{label}</span>
      {detail && (
        <span id={detailId} className="text-sm font-normal tabular-nums">
          {detail}
        </span>
      )}
    </button>
  );
}
