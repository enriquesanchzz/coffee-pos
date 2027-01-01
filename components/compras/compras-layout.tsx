"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { COMPRAS_SECTIONS } from "@/lib/navigation";

// Todas las pantallas de Compras comparten sus pestañas; la activa sale de la
// URL, así que una orden, un proveedor o un conteo abiertos dejan marcada la
// suya.
export function ComprasLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionLayout title="Compras" nav={<SectionLinksNav label="Secciones de Compras" sections={COMPRAS_SECTIONS} />}>
      {children}
    </SectionLayout>
  );
}
