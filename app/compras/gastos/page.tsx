import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getExpenses } from "@/lib/expenses";
import { zonedDateKey } from "@/lib/time";
import { monthRange, parseMonthKey, shiftMonth } from "@/lib/expense-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { PageHeader } from "@/components/layout/page-header";
import { ExpensesManager } from "@/components/compras/expenses-manager";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Gastos" };

function monthName(key: string) {
  const { year, month } = parseMonthKey(key)!;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("es-MX", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Gastos de operación por mes. Solo ADMINISTRADOR (requireAdminPage), como
// las acciones de actions/expenses.ts.
export default async function GastosPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const employee = await requireAdminPage("/compras/gastos");
  const today = zonedDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const params = await searchParams;
  const month = parseMonthKey(params.mes) ? params.mes! : currentMonth;
  const { from, to } = monthRange(month);

  const [{ rows, totals }, openShift] = await Promise.all([
    getExpenses(from, to),
    prisma.shift.findFirst({ where: { branchId: DEFAULT_BRANCH_ID, status: "ABIERTO" }, select: { id: true } }),
  ]);

  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
          <PageHeader level={2} title="Gastos" />
          <p className="text-sm text-muted-foreground">
            Renta, sueldos, servicios y demás gastos de operación. Las compras de mercancía e insumos no van aquí: ya
            cuentan como costo en Reportes → Utilidad, donde también se restan estos gastos.
          </p>

          <nav aria-label="Mes" className="flex items-center justify-between gap-2">
            <Link href={`/compras/gastos?mes=${previous}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              ← {monthName(previous)}
            </Link>
            <h3 className="text-base font-semibold capitalize" data-testid="gastos-mes-actual">
              {monthName(month)}
            </h3>
            {month < currentMonth ? (
              <Link href={`/compras/gastos?mes=${next}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {monthName(next)} →
              </Link>
            ) : (
              <span aria-hidden="true" />
            )}
          </nav>

          <ExpensesManager
            key={month}
            employeeId={employee.id}
            month={month}
            monthLabel={monthName(month)}
            previousMonthLabel={monthName(previous)}
            defaultDate={month === currentMonth ? today : from}
            today={today}
            hasOpenShift={openShift !== null}
            rows={rows}
            totals={totals}
          />
        </div>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
