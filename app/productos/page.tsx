import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import { ensurePetStockItems } from "@/lib/pet-stock";
import { requireAdminPage } from "@/lib/admin-page";
import {
  getRecipeOverview,
  getProductCategories,
  getIngredientPickerOptions,
  getTargetFoodCostPercent,
} from "@/lib/recipes";
import { countCatalogIssues } from "@/lib/catalog-quality";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ProductosWorkspace } from "@/components/productos/productos-workspace";

export const metadata: Metadata = { title: "Productos" };

export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ producto?: string }> }) {
  const employee = await requireAdminPage("/productos");
  // Crea el inventario de las variantes de Pet Shop que aún no lo tengan
  // (idempotente; también cubre los productos de antes de este cambio).
  await ensurePetStockItems();

  const { producto } = await searchParams;
  const [products, categories, ingredientOptions, targetFoodCostPercent, suppliers, qualityIssues] = await Promise.all([
    getRecipeOverview(),
    getProductCategories(),
    getIngredientPickerOptions(),
    getTargetFoodCostPercent(),
    // Para el costo al dar de alta un producto.
    prisma.supplier.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    countCatalogIssues(),
  ]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ProductosWorkspace
        products={products}
        categories={categories}
        ingredientOptions={ingredientOptions}
        targetFoodCostPercent={targetFoodCostPercent}
        suppliers={suppliers}
        employeeId={employee.id}
        // Enlace directo (desde Calidad del catálogo): /productos?producto=<id>.
        initialProductId={products.some((p) => p.id === producto) ? producto : undefined}
        qualityIssues={qualityIssues}
      />
    </AuthenticatedShell>
  );
}
