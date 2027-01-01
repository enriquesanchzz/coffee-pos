"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { BULK_PRICES_HREF } from "@/lib/bulk-prices-shared";
import { CATALOG_QUALITY_HREF } from "@/lib/catalog-quality-shared";
import { KITS_HREF } from "@/lib/kits-shared";
import type { ProductCategoryOption } from "@/lib/recipes";
import { cn } from "@/lib/utils";

const rowClass =
  "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

// Lo de Productos que se usa de vez en cuando.
export function ProductsMenu({
  open,
  onClose,
  showInactive,
  onShowInactive,
  onLabels,
  onNewCategory,
  onEditCategories,
}: {
  open: boolean;
  onClose: () => void;
  showInactive: boolean;
  onShowInactive: (show: boolean) => void;
  onLabels: () => void;
  onNewCategory: () => void;
  onEditCategories: () => void;
}) {
  const arrow = <ChevronRight className="h-5 w-5 flex-shrink-0" aria-hidden="true" />;
  return (
    <Dialog open={open} onOpenChange={onClose} title="Más opciones">
      <div className="flex flex-col">
        <Link href={BULK_PRICES_HREF} className={cn(rowClass, "md:hidden")}>
          Cambiar precios {arrow}
        </Link>
        <Link href={KITS_HREF} className={rowClass}>
          Kits {arrow}
        </Link>
        <button type="button" onClick={onLabels} className={rowClass}>
          Etiquetas {arrow}
        </button>
        <Link href={CATALOG_QUALITY_HREF} className={rowClass}>
          Calidad del catálogo {arrow}
        </Link>
        <button type="button" onClick={onNewCategory} className={rowClass}>
          Nueva categoría {arrow}
        </button>
        <button type="button" onClick={onEditCategories} className={rowClass}>
          Editar categorías {arrow}
        </button>
        <div className="flex min-h-12 items-center justify-between gap-3 px-3 text-base font-medium">
          <span aria-hidden="true">Mostrar inactivos</span>
          <Switch label="Mostrar inactivos" checked={showInactive} onChange={onShowInactive} />
        </div>
      </div>
    </Dialog>
  );
}

// Todas las categorías, para elegir cuál editar.
export function CategoriesDialog({
  categories,
  onEdit,
  onClose,
}: {
  categories: ProductCategoryOption[];
  onEdit: (category: ProductCategoryOption) => void;
  onClose: () => void;
}) {
  const ids = new Set(categories.map((c) => c.id));
  const tops = categories.filter((c) => !c.parentId || !ids.has(c.parentId));
  return (
    <Dialog open onOpenChange={onClose} title="Editar categorías">
      <div className="flex flex-col gap-4">
        {(["PET_SHOP", "CAFE"] as const).map((unit) => {
          const list = tops.filter((c) => c.businessUnit === unit);
          return (
            list.length > 0 && (
              <section key={unit} aria-label={BUSINESS_UNIT_LABELS[unit]} className="flex flex-col gap-1">
                <h3 className="text-base font-semibold">{BUSINESS_UNIT_LABELS[unit]}</h3>
                <ul className="divide-y divide-border">
                  {list
                    .flatMap((top) => [top, ...categories.filter((c) => c.parentId === top.id)])
                    .map((c) => (
                      <li key={c.id} className={cn("flex items-center justify-between gap-3 py-1", c.parentId && ids.has(c.parentId) && "pl-5")}>
                        <span className="min-w-0 break-words text-base">{c.name}</span>
                        <Button variant="outline" aria-label={`Editar categoría ${c.name}`} onClick={() => onEdit(c)} className="min-h-11 flex-shrink-0">
                          Editar
                        </Button>
                      </li>
                    ))}
                </ul>
              </section>
            )
          );
        })}
      </div>
    </Dialog>
  );
}
