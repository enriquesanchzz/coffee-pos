"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { DESCUENTOS_SECTIONS } from "@/lib/navigation";

// Promociones, códigos, ofertas relámpago y temporadas en un solo módulo.
export function DescuentosLayout({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SectionLayout title="Descuentos" action={action} nav={<SectionLinksNav label="Secciones de Descuentos" sections={DESCUENTOS_SECTIONS} />}>
      {children}
    </SectionLayout>
  );
}
