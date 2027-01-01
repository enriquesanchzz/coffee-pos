import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { getInventoryOverview } from "@/lib/inventory";
import { cn, unitLabel } from "@/lib/utils";
import { sectionContentClass } from "@/components/layout/module-classes";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { InventorySettingsForm } from "@/components/configuracion/inventory-settings-form";
import { ReorderThresholdsEditor } from "@/components/configuracion/reorder-thresholds-editor";

export const metadata: Metadata = { title: "Inventario · Ajustes" };

// Ajustes de inventario (antes en Configuración → Inventario): qué pasa al
// vender sin insumos suficientes y mínimos de stock por insumo. Guardar
// sigue pidiendo sesión de Administración con password.
export default async function InventarioAjustesPage() {
  const actor = await requireAdminPage("/inventario/ajustes");
  const [settings, items] = await Promise.all([getBusinessSettings(), getInventoryOverview()]);

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name}>
      <div className={cn(sectionContentClass, "max-w-4xl pt-4")}>
        <h1 className="text-2xl font-semibold leading-8">Ajustes de inventario</h1>
        <InventorySettingsForm initial={settings} />
        <ReorderThresholdsEditor
          rows={items.map((i) => ({
            ingredientId: i.id,
            name: i.name,
            categoryName: i.categoryName,
            unit: unitLabel(i.baseUnit),
            quantity: i.quantity,
            threshold: i.reorderThreshold,
          }))}
        />
      </div>
    </AuthenticatedShell>
  );
}
