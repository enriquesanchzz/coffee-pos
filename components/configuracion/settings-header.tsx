import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { roundButtonClass } from "@/components/layout/module-classes";
import { SETTINGS_HREF } from "@/lib/navigation";

// Encabezado de una sección de Ajustes. Son sus migas de pan: el botón
// regresa a Ajustes y la página actual es el título.
export function SettingsHeader({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex flex-shrink-0 flex-col gap-2 px-4 pb-3 pt-4 md:px-6">
      <nav aria-label="Migas de pan">
        <ol className="flex items-center gap-3">
          <li>
            <Link href={SETTINGS_HREF} aria-label="Volver a Ajustes" className={roundButtonClass}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          </li>
          <li className="min-w-0">
            <h1 aria-current="page" className="break-words text-2xl font-semibold leading-8">
              {title}
            </h1>
          </li>
        </ol>
      </nav>
      {description && <p className="max-w-3xl text-base text-muted-foreground">{description}</p>}
      {children}
    </header>
  );
}
