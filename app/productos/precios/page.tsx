import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { getBulkPriceRows, listPriceBatches } from "@/lib/bulk-prices";
import { BULK_PRICES_HREF } from "@/lib/bulk-prices-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { BulkPriceEditor } from "@/components/productos/bulk-price-editor";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Cambiar precios" };

// Cambio de precios en lote (lib/bulk-prices-shared.ts): una regla (%, monto
// o precio fijo, con redondeo) a muchos productos, con vista previa, margen
// y deshacer.
export default async function CambiarPreciosPage() {
  const employee = await requireAdminPage(BULK_PRICES_HREF);
  const [rows, batches, settings] = await Promise.all([getBulkPriceRows(), listPriceBatches(), getBusinessSettings()]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} crumb="Cambiar precios">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Cambiar precios</h1>
            <p className="text-sm text-muted-foreground">
              Sube o baja muchos precios a la vez: elige los productos, la regla y el redondeo, revisa el margen y aplica.
            </p>
          </div>
          <Link href="/productos" className={buttonVariants({ variant: "outline", size: "sm" })}>
            ← Productos
          </Link>
        </div>
        <BulkPriceEditor
          rows={rows}
          batches={batches}
          employeeId={employee.id}
          tax={{ taxMode: settings.taxMode, taxRatePercent: settings.taxRatePercent }}
        />
      </div>
    </AuthenticatedShell>
  );
}
