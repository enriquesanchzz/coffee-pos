import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { listKitCategories, listKitComponentOptions, listKits } from "@/lib/kits";
import { KITS_HREF } from "@/lib/kits-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { sectionContentClass } from "@/components/layout/module-classes";
import { KitEditor } from "@/components/productos/kit-editor";

export const metadata: Metadata = { title: "Kits" };

// Kits por componentes (lib/kits-shared.ts): productos de Pet Shop que se
// arman con piezas que ya se venden y descuentan cada una al venderse.
export default async function KitsPage() {
  const employee = await requireAdminPage(KITS_HREF);
  const [kits, options, categories, settings] = await Promise.all([
    listKits(),
    listKitComponentOptions(),
    listKitCategories(),
    getBusinessSettings(),
  ]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} crumb="Kits">
      <div className={sectionContentClass}>
        <div>
          <h1 className="text-2xl font-semibold leading-8">Kits</h1>
          <p className="text-sm text-muted-foreground">
            Paquetes de Pet Shop con su propio precio. No llevan inventario propio: al venderse descuentan cada pieza, y en la caja
            y la tienda hay tantos como alcancen sus piezas.
          </p>
        </div>
        <KitEditor
          kits={kits}
          options={options}
          categories={categories}
          employeeId={employee.id}
          tax={{ taxMode: settings.taxMode, taxRatePercent: settings.taxRatePercent }}
        />
      </div>
    </AuthenticatedShell>
  );
}
