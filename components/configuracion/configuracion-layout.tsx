import { SettingsHeader } from "./settings-header";

// Marco de cada sección de Ajustes: regresar, título y el contenido con su
// propio desplazamiento. Las secciones se dan de alta en lib/navigation.ts
// (SETTINGS_GROUPS).
export function ConfiguracionLayout({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <SettingsHeader title={title} description={description} />
      <div className="flex max-w-4xl flex-col gap-4 px-4 pb-6 pt-1 md:px-6">{children}</div>
    </div>
  );
}
