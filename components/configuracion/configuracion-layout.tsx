"use client";

import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { ADMINISTRACION_SECTIONS } from "@/lib/navigation";

// Administración (Resumen + Configuración) con el mismo esquema que el
// POS/Compras: encabezado del módulo, columna con una sección por tipo de
// ajuste y el contenido a la derecha. Las secciones nuevas se agregan en
// lib/navigation.ts (ADMINISTRACION_SECTIONS).
export function ConfiguracionLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionLayout
      title="Administración"
      description="Resumen del día, bitácora, tu cuenta y ajustes de la sucursal."
      nav={<SectionLinksNav label="Secciones de Administración" sections={ADMINISTRACION_SECTIONS} />}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">{children}</div>
    </SectionLayout>
  );
}
