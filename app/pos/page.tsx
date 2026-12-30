import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentEmployee, needsPosIdentification, resolveRoleName } from "@/lib/session";
import { getCatalog, getOpenShift, getExtraIngredientOptions, getTopSellerProductIds } from "@/lib/catalog";
import { getKnownAllergenTags } from "@/lib/customers";
import { hasActivePromotions } from "@/lib/promotions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getBusinessSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PosWorkspace } from "@/components/pos/pos-workspace";
import { ShiftOpenForm } from "@/components/pos/shift-open-form";

export const metadata: Metadata = { title: "Punto de Venta" };

export default async function PosPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  // PIN por venta (Configuración → Seguridad): sin redirigir — al cobrar el
  // servidor refresca esta página con la identificación ya consumida y el
  // aviso de "Venta registrada" (cambio a entregar) debe seguir a la vista.
  // El POS se cubre con "¿Quién atiende?" al cerrar ese aviso.
  const locked = await needsPosIdentification();
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";

  const [shift, catalog, extraIngredientOptions, allergenTags, settings, topSellerIds, promotionsActive] = await Promise.all([
    getOpenShift(DEFAULT_BRANCH_ID),
    getCatalog(DEFAULT_BRANCH_ID),
    getExtraIngredientOptions(),
    getKnownAllergenTags(),
    getBusinessSettings(),
    // Ordenan la vista "Todo" del catálogo.
    getTopSellerProductIds(DEFAULT_BRANCH_ID, { limit: 40 }),
    hasActivePromotions(),
  ]);
  // H4: quién abrió la caja y si el turno lleva demasiado abierto (se
  // calcula aquí, en el servidor, para no depender del reloj de la tablet).
  const hoursOpen = shift ? Math.floor((Date.now() - shift.openedAt.getTime()) / 3_600_000) : 0;
  const shiftInfo = shift
    ? {
        cashierName: shift.cashier.name,
        openedAtLabel: formatDateTime(shift.openedAt),
        hoursOpen,
        overdue: hoursOpen >= settings.shiftWarnHours,
      }
    : null;

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden" srTitle="Punto de Venta">
      {shift ? (
        <PosWorkspace
          locked={locked}
          catalog={catalog}
          topSellerIds={topSellerIds}
          promotionsActive={promotionsActive}
          branchId={DEFAULT_BRANCH_ID}
          shiftId={shift.id}
          shiftInfo={shiftInfo!}
          employee={{ id: employee.id, name: employee.name }}
          extraIngredientOptions={extraIngredientOptions}
          allergenSuggestions={allergenTags}
        />
      ) : (
        <div className="flex h-full items-center justify-center p-6">
          <ShiftOpenForm branchId={DEFAULT_BRANCH_ID} employeeId={employee.id} />
        </div>
      )}
    </AuthenticatedShell>
  );
}
