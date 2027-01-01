import { cn } from "@/lib/utils";

// Piezas de las pantallas de Reportes. La cifra principal va en miel y a lo
// ancho en celular; las demás, en blanco.
export function ReportStats({ children, testId, className }: { children: React.ReactNode; testId?: string; className?: string }) {
  return (
    <div data-testid={testId} className={cn("grid grid-cols-2 gap-2 md:gap-3", className)}>
      {children}
    </div>
  );
}

export function ReportStat({
  label,
  value,
  note,
  main = false,
  alert = false,
  testId,
  className,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  main?: boolean;
  alert?: boolean;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-2xl px-4 py-3",
        main ? "bg-nav-active text-nav-active-foreground max-md:col-span-2" : alert ? "bg-destructive/10" : "bg-card",
        className
      )}
    >
      <p className="text-base font-medium">{label}</p>
      <p data-testid={testId} className={cn("break-words font-bold tabular-nums tracking-tight", main ? "text-3xl md:text-4xl" : "text-xl md:text-2xl")}>
        {value}
      </p>
      {note && <p className={cn("text-sm", !main && !alert && "text-muted-foreground")}>{note}</p>}
    </div>
  );
}

// Tarjeta con título; `aside` es el dato que resume lo de abajo.
export function ReportCard({
  title,
  aside,
  note,
  testId,
  className,
  children,
}: {
  title: React.ReactNode;
  aside?: React.ReactNode;
  note?: React.ReactNode;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section data-testid={testId} className={cn("flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-4", className)}>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-base font-semibold">{title}</h3>
          {aside && <p className="text-sm text-muted-foreground">{aside}</p>}
        </div>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

// Lo que hay que saber antes de leer las cifras.
export function ReportNotice({ children, action, testId }: { children: React.ReactNode; action?: React.ReactNode; testId?: string }) {
  return (
    <div role="note" data-testid={testId} className="flex items-center justify-between gap-3 rounded-2xl bg-warning-muted px-4 py-2 text-base">
      <p className="min-w-0 py-1">{children}</p>
      {action}
    </div>
  );
}

// Tabla ancha: se desliza de lado dentro de su tarjeta, también con teclado.
export function ScrollArea({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("overflow-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", className)}
    >
      {children}
    </div>
  );
}

export const reportListClass = "divide-y divide-border text-base";
export const reportRowClass = "flex items-baseline justify-between gap-3 py-2";
export const reportLinkClass =
  "flex min-h-11 flex-shrink-0 items-center rounded-2xl border border-primary bg-card px-4 text-base font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:border-foreground";
