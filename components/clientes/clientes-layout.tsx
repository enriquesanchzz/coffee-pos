"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { CLIENTES_SECTIONS } from "@/lib/navigation";

// Clientes con sus pestañas (Mensajes y Opiniones juntan varias pantallas).
export function ClientesLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionLayout title="Clientes" nav={<SectionLinksNav label="Secciones de Clientes" sections={CLIENTES_SECTIONS} />}>
      {children}
    </SectionLayout>
  );
}
