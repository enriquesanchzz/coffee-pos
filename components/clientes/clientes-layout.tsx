"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { CLIENTES_SECTIONS } from "@/lib/navigation";

// Clientes con su columna de secciones (Clientes, Mascotas, Recordatorios,
// Cumpleaños, Lealtad), igual que Administración y Compras.
export function ClientesLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionLayout
      title="Clientes"
      description="Clientes, sus mascotas, recordatorios, avisos de existencia, carritos sin terminar, opiniones, buzón, cumpleaños, lealtad y limpieza (duplicados e importar)."
      nav={<SectionLinksNav label="Secciones de Clientes" sections={CLIENTES_SECTIONS} />}
    >
      {children}
    </SectionLayout>
  );
}
