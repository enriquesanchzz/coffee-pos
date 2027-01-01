import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ConfiguracionLayout } from "./configuracion-layout";

// Marco de cada pantalla de /configuracion.
export function ConfigSectionPage({
  employeeName,
  title,
  description,
  children,
}: {
  employeeName: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <AuthenticatedShell isAdmin employeeName={employeeName} contentClassName="overflow-hidden">
      <ConfiguracionLayout title={title} description={description}>
        {children}
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}
