import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getActiveSuppliers, getIngredientOptions, getSupplierCostMap } from "@/lib/purchases";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { NewOrderForm } from "@/components/compras/new-order-form";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Nueva orden de compra" };

export default async function NuevaOrdenPage({ searchParams }: { searchParams: Promise<{ insumo?: string }> }) {
  // "Pedir" desde stock bajo (S6) llega con el insumo ya elegido.
  const { insumo } = await searchParams;
  const employee = await requireAdminPage("/compras/nueva");
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "ORDEN_COMPRA_CREAR"))) {
    redirect("/compras");
  }

  const [suppliers, ingredients, supplierCostsBySupplier] = await Promise.all([
    getActiveSuppliers(),
    getIngredientOptions(),
    getSupplierCostMap(),
  ]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout>
        {suppliers.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col gap-2 p-6">
            <p className="text-sm text-muted-foreground">
              Todavía no hay proveedores activos — crea uno antes de armar una orden.
            </p>
            <Link href="/compras/proveedores/nuevo" className={buttonVariants({ className: "w-fit" })}>
              + Nuevo proveedor
            </Link>
          </div>
        ) : (
          <NewOrderForm
            employeeId={employee.id}
            suppliers={suppliers}
            ingredients={ingredients}
            supplierCostsBySupplier={supplierCostsBySupplier}
            initialIngredientId={typeof insumo === "string" ? insumo : undefined}
          />
        )}
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
