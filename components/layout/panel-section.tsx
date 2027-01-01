import { ChevronRight } from "lucide-react";

// Apartado de un panel de detalle, con su título y una línea debajo.
export function PanelSection({ title, testId, children }: { title: string; testId?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} data-testid={testId} className="flex flex-col gap-3">
      <h3 className="border-b border-border pb-2 text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

// Lo que se consulta de vez en cuando: un renglón que se abre ahí mismo.
export function PanelDetails({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <details id={id} className="group border-b border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-md text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronRight className="h-5 w-5 flex-shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 pb-4 pt-1">{children}</div>
    </details>
  );
}
