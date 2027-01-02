"use client";

import { useState, useTransition } from "react";
import type { BusinessUnit, ProductTrait } from "@prisma/client";
import {
  createProductCategory as createProductCategoryAction,
  deleteProductCategory as deleteProductCategoryAction,
  updateProductCategory as updateProductCategoryAction,
} from "@/actions/recipes";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import type { ProductCategoryOption } from "@/lib/recipes";
import { BusinessUnitSelect } from "./business-unit-select";
import { CategoryIconPicker } from "./category-icon-picker";
import { TraitPicker } from "./new-product-form";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const updateProductCategory = withActionErrors(updateProductCategoryAction);
const deleteProductCategory = withActionErrors(deleteProductCategoryAction);
const createProductCategory = withActionErrors(createProductCategoryAction);

// category = null: "+ Nueva categoría" (mismo formulario, en el negocio
// que se está viendo).
export function EditCategoryDialog({
  category,
  productCount = 0,
  defaultUnit = "CAFE",
  categories,
  employeeId,
  onClose,
  onSaved,
  onDeleted,
}: {
  category: ProductCategoryOption | null;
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
  const current = category ?? undefined;
  const [name, setName] = useState(category?.name ?? "");
  const [shortName, setShortName] = useState(current?.shortName ?? "");
  const [icon, setIcon] = useState<string | null>(category?.icon ?? null);
  const [imageUrl, setImageUrl] = useState(category?.imageUrl ?? "");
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
          ...(parentId ? {} : { imageUrl }),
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
        {(parentUnit ?? businessUnit) === "PET_SHOP" && !parentId && (
          <ImageUpload
            id="edit-category-photo"
            label="Foto en la tienda (opcional)"
            value={imageUrl}
            onChange={setImageUrl}
            fit="contain"
            hint="Sale en la tarjeta de la categoría. De preferencia el producto solo, con fondo liso: se le quita solo. Sin foto, se usa la de uno de sus productos."
          />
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
