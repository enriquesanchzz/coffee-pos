"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { DESCUENTOS_SECTIONS } from "@/lib/navigation";

// Promociones, códigos, ofertas relámpago y temporadas en un solo módulo.
export function DescuentosLayout({ action, header, children }: { action?: React.ReactNode; header?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SectionLayout title="Descuentos" action={action} header={header} nav={<SectionLinksNav label="Secciones de Descuentos" sections={DESCUENTOS_SECTIONS} />}>
      {children}
    </SectionLayout>
  );
}
