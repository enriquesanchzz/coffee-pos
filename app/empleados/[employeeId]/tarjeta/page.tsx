import type { Metadata } from "next";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { TicketActions } from "@/components/receipts/ticket-actions";

export const metadata: Metadata = { title: "Tarjeta de empleado" };

// Tarjeta imprimible (tamaño credencial, 85.6 × 54 mm) con el QR del código
// de la tarjeta (Employee.badgeCode) — el mismo tipo de lector que ya lee
// las tarjetas de lealtad la "teclea" en la pantalla de PIN del POS.
export default async function TarjetaEmpleadoPage({ params }: { params: Promise<{ employeeId: string }> }) {
  const { employeeId } = await params;
  await requireAdminPage(`/empleados/${employeeId}`);
  const [employee, settings] = await Promise.all([
    prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true, badgeCode: true, isActive: true } }),
    getBusinessSettings(),
  ]);
  if (!employee?.badgeCode) notFound();
  const qrSvg = await QRCode.toString(employee.badgeCode, { type: "svg", margin: 0, errorCorrectionLevel: "M" });

  return (
    <div className="min-h-screen bg-muted/30 py-6 print:bg-white print:py-0">
      <TicketActions backHref={`/empleados/${employeeId}`} />
      <div
        className="mx-auto flex items-center gap-4 overflow-hidden rounded-xl border border-border bg-white p-4 text-black print:rounded-none print:border-black"
        style={{ width: "85.6mm", height: "54mm" }}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wide">{settings.businessName}</p>
            <h1 className="mt-1 break-words text-base font-bold leading-tight">{employee.name}</h1>
            <p className="text-[10px]">Tarjeta de empleado</p>
          </div>
          <div>
            <p className="font-mono text-[10px] font-semibold">{employee.badgeCode}</p>
            {!employee.isActive && <p className="text-[9px] font-semibold">EMPLEADO INACTIVO</p>}
            <p className="text-[8px] leading-tight">Pásala por el lector del POS para identificarte. Es personal: no la prestes.</p>
          </div>
        </div>
        <div className="h-[32mm] w-[32mm] flex-shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
      </div>
    </div>
  );
}
