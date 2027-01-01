import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getFlashProductOptions, listFlashSales } from "@/lib/flash-sales";
import { FLASH_SALES_HREF } from "@/lib/flash-sales-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { sectionContentClass } from "@/components/layout/module-classes";
import { DescuentosLayout } from "@/components/promociones/descuentos-layout";
import { FlashSaleForm, FlashSaleList } from "@/components/promociones/flash-sales-board";

export const metadata: Metadata = { title: "Ofertas relámpago" };

// Ofertas relámpago de la tienda en línea (lib/flash-sales.ts): precio de
// oferta por tiempo limitado con cuenta regresiva en la tienda.
export default async function OfertasRelampagoPage() {
  const employee = await requireAdminPage(FLASH_SALES_HREF);
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "PROMOCION_GESTIONAR"))) redirect("/administracion");
  const [sales, products] = await Promise.all([listFlashSales(), getFlashProductOptions()]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <DescuentosLayout>
      <div className={sectionContentClass}>
        <div className="px-1">
          <h2 className="sr-only">Ofertas relámpago</h2>
          <p className="text-sm text-muted-foreground">
              Un descuento por tiempo limitado en productos de la tienda en línea, con cuenta regresiva en el catálogo y en la ficha. El
              pedido guarda el precio de oferta y la caja lo respeta al cobrar. No aplica en ventas de mostrador.
          </p>
        </div>

        <section aria-labelledby="nueva-oferta" className="rounded-2xl bg-card p-4">
          <h3 id="nueva-oferta" className="mb-3 text-base font-semibold">
            Nueva oferta
          </h3>
          {products.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay productos en la tienda en línea.</p>
          ) : (
            <FlashSaleForm products={products} />
          )}
        </section>

        <section aria-labelledby="ofertas" className="rounded-2xl bg-card p-4">
          <h3 id="ofertas" className="mb-1 text-base font-semibold">
            Ofertas
          </h3>
          <FlashSaleList
            sales={sales.map((s) => ({ ...s, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() }))}
          />
        </section>
      </div>
      </DescuentosLayout>
    </AuthenticatedShell>
  );
}
