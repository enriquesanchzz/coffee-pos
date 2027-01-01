"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Settings } from "lucide-react";
import { textActionClass } from "@/components/layout/module-classes";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { IngredientCategoryOption, InventoryOverviewItem } from "@/lib/inventory";
import { CategoryFormDialog } from "./category-form-dialog";
import { IngredientFormDialog } from "./ingredient-form-dialog";

export function NewIngredientButton({
  categories,
  categoryId,
  employeeId,
}: {
  categories: IngredientCategoryOption[];
  // La que se está viendo.
  categoryId?: string;
  employeeId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-label="+ Nuevo insumo" className="min-h-11" disabled={categories.length === 0} onClick={() => setOpen(true)}>
        <span>
          + Nuevo<span className="max-md:hidden"> insumo</span>
        </span>
      </Button>
      <IngredientFormDialog
        open={open}
        ingredient={null}
        categories={categories}
        defaultCategoryId={categoryId}
        employeeId={employeeId}
        onOpenChange={setOpen}
        onSaved={() => router.refresh()}
      />
    </>
  );
}

export function EditIngredientButton({
  ingredient,
  categories,
  employeeId,
}: {
  ingredient: InventoryOverviewItem;
  categories: IngredientCategoryOption[];
  employeeId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={textActionClass}>
        Editar insumo
      </button>
      <IngredientFormDialog
        open={open}
        ingredient={ingredient}
        categories={categories}
        employeeId={employeeId}
        onOpenChange={setOpen}
        onSaved={() => router.refresh()}
      />
    </>
  );
}

// Categorías de insumo y, aparte, la venta con faltantes y los mínimos.
export function InventoryOptionsButton({ categories, employeeId }: { categories: IngredientCategoryOption[]; employeeId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // "nueva" o la que se está editando.
  const [editing, setEditing] = useState<IngredientCategoryOption | "nueva" | null>(null);

  function edit(target: IngredientCategoryOption | "nueva") {
    setOpen(false);
    setEditing(target);
  }

  return (
    <>
      <Button variant="outline" aria-label="Categorías y ajustes" className="min-h-11 bg-card max-md:w-11 max-md:px-0" onClick={() => setOpen(true)}>
        <Settings className="h-5 w-5 md:hidden" aria-hidden="true" />
        <span className="max-md:hidden">Categorías y ajustes</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Categorías y ajustes">
        <div className="flex flex-col gap-3">
          <Link
            href="/inventario/ajustes"
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-muted px-4 py-2 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Ajustes: venta con faltantes y mínimos
            <ChevronRight className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          </Link>
          <Button variant="outline" className="min-h-12 text-base" onClick={() => edit("nueva")}>
            + Nueva categoría
          </Button>
          <ul aria-label="Categorías" className="divide-y divide-border">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-1">
                <span className="min-w-0 break-words text-base">{c.name}</span>
                <Button variant="outline" aria-label={`Editar categoría ${c.name}`} className="min-h-11 flex-shrink-0" onClick={() => edit(c)}>
                  Editar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog>
      <CategoryFormDialog
        open={editing !== null}
        category={editing === "nueva" ? null : editing}
        employeeId={employeeId}
        onOpenChange={(next) => !next && setEditing(null)}
        onSaved={() => router.refresh()}
      />
    </>
  );
}
