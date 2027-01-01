import { SectionHeader, SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { COMPRAS_SECTIONS } from "@/lib/navigation";

// Todas las pantallas de Compras comparten sus pestañas; la activa sale de la
// URL, así que un proveedor o un conteo abiertos dejan marcada la suya.
const nav = <SectionLinksNav label="Secciones de Compras" sections={COMPRAS_SECTIONS} />;

export function ComprasLayout({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SectionLayout title="Compras" action={action} nav={nav}>
      {children}
    </SectionLayout>
  );
}

// Lo mismo, para las órdenes con su detalle al lado.
export function ComprasHeader({ action }: { action?: React.ReactNode }) {
  return <SectionHeader title="Compras" action={action} nav={nav} />;
}
