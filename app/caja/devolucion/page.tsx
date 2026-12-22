import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { getOpenShift } from "@/lib/catalog";
import { getBusinessSettings } from "@/lib/settings";
import { getSaleForReturn } from "@/lib/returns";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { SaleReturnForm } from "@/components/caja/sale-return-form";

export const metadata: Metadata = { title: "Devolución o cambio" };

// Devolución o cambio de una venta cobrada (createSaleReturn en
// actions/pos.ts). Se busca por el folio del ticket o llega desde Ventas →
// detalle (?venta=<id>). Necesita turno abierto: el reembolso sale de él.
export default async function DevolucionPage({ searchParams }: { searchParams: Promise<{ venta?: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const [shift, settings, { venta }] = await Promise.all([getOpenShift(DEFAULT_BRANCH_ID), getBusinessSettings(), searchParams]);

  const initialSale =
    venta && (await prisma.sale.findFirst({ where: { id: venta, branchId: DEFAULT_BRANCH_ID }, select: { id: true } }))
      ? await getSaleForReturn(prisma, venta)
      : null;

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} crumb="Devolución o cambio">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4 sm:p-6">
        <Link href="/caja" className="text-sm text-muted-foreground hover:underline print:hidden">
          ← Volver a Caja
        </Link>
        <PageHeader
          title="Devolución o cambio"
          description="El cliente regresa piezas de una compra: se le devuelve el dinero o se le da un vale para llevarse otra cosa."
        />
        {shift ? (
          <SaleReturnForm
            initialSale={initialSale}
            branchId={DEFAULT_BRANCH_ID}
            shiftId={shift.id}
            employeeId={employee.id}
            returnDays={Math.max(settings.storeReturnDays, 1)}
          />
        ) : (
          <Alert variant="warning">
            Abre un turno en <Link href="/caja" className="underline">Caja</Link> para hacer devoluciones: el reembolso sale del
            turno abierto.
          </Alert>
        )}
      </div>
    </AuthenticatedShell>
  );
}
