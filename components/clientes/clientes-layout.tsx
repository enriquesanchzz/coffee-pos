import { SectionHeader, SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { CLIENTES_SECTIONS } from "@/lib/navigation";
import { getMessageCounts } from "@/lib/customer-messages";

async function ClientesNav() {
  return <SectionLinksNav label="Secciones de Clientes" sections={CLIENTES_SECTIONS} counts={await getMessageCounts()} />;
}

// Clientes con sus pestañas (Mensajes y Opiniones juntan varias pantallas).
export function ClientesLayout({ action, header, children }: { action?: React.ReactNode; header?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SectionLayout title="Clientes" action={action} nav={<ClientesNav />} header={header}>
      {children}
    </SectionLayout>
  );
}

// Lo mismo, para la lista con la ficha al lado.
export function ClientesHeader({ action, children }: { action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <SectionHeader title="Clientes" action={action} nav={<ClientesNav />}>
      {children}
    </SectionHeader>
  );
}
