"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setProductCategory as setProductCategoryAction } from "@/actions/recipes";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { canMoveToUnit } from "@/lib/product-traits";
import type { ProductCategoryOption, RecipeOverviewProduct } from "@/lib/recipes";

const setProductCategory = withActionErrors(setProductCategoryAction);

// Categoría de un producto ya creado. Las subcategorías salen como
// "Ropa › Suéteres", junto a su categoría.
export function ProductCategoryCard({
  product,
  categories,
  employeeId,
}: {
  product: RecipeOverviewProduct;
  categories: ProductCategoryOption[];
  employeeId: string;
}) {
  const router = useRouter();
  const notify = useToast();
  const [categoryId, setCategoryId] = useState(product.categoryId);
  useEffect(() => setCategoryId(product.categoryId), [product.id, product.categoryId]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const options = categories
    .filter((c) => c.id === product.categoryId || canMoveToUnit(product.type, product.businessUnit, c.businessUnit))
    .map((c) => ({ id: c.id, label: c.parentName ? `${c.parentName} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        await setProductCategory({ employeeId, productId: product.id, categoryId });
        notify("Categoría guardada.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cambiar la categoría.");
      }
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor={`category-${product.id}`}>Categoría</Label>
            <Select
              id={`category-${product.id}`}
              className="h-11"
              value={categoryId}
              disabled={isPending}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
          <Button type="button" className="h-11" disabled={isPending || categoryId === product.categoryId} onClick={save}>
            {isPending ? "Guardando…" : "Guardar categoría"}
          </Button>
        </div>
        {error && <Alert variant="error">{error}</Alert>}
      </CardContent>
    </Card>
  );
}
