import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { listKitCategories, listKitComponentOptions, listKits } from "@/lib/kits";
import { KITS_HREF } from "@/lib/kits-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { KitEditor } from "@/components/productos/kit-editor";
import { buttonVariants } from "@/components/ui/button";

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
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Kits</h1>
            <p className="text-sm text-muted-foreground">
              Paquetes de Pet Shop con su propio precio. No llevan inventario propio: al venderse descuentan cada pieza, y en la caja
              y la tienda hay tantos como alcancen sus piezas.
            </p>
          </div>
          <Link href="/productos" className={buttonVariants({ variant: "outline", size: "sm" })}>
            ← Productos
          </Link>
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
