import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { listTrash } from "@/lib/trash";
import { TRASH_DAYS, TRASH_HREF } from "@/lib/trash-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ConfiguracionLayout } from "@/components/configuracion/configuracion-layout";
import { TrashList } from "@/components/administracion/trash-list";

export const metadata: Metadata = { title: "Papelera" };
export const dynamic = "force-dynamic";

export default async function PapeleraPage() {
  const employee = await requireAdminPage(TRASH_HREF);
  const items = await listTrash();

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ConfiguracionLayout>
        <div>
          <h2 className="text-lg font-semibold">Papelera</h2>
          <p className="text-sm text-muted-foreground">
            Productos, insumos, gastos, temporadas, colecciones y mascotas que se borraron. Se pueden restaurar durante {TRASH_DAYS} días;
            después se borran solos.
          </p>
        </div>
        <TrashList items={items} />
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}
