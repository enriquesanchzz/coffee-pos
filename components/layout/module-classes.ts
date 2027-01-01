// Clases de las pantallas de la operación diaria (module-screen.tsx). Aparte
// y sin "use client" para poder usarlas también en páginas del servidor.
export const roundButtonClass =
  "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
export const primaryActionClass = "min-h-16 w-full whitespace-normal rounded-2xl px-4 text-lg font-semibold leading-6 tabular-nums";
export const secondaryActionClass = "min-h-14 w-full whitespace-normal rounded-2xl border-primary px-4 dark:border-foreground text-base font-semibold";
export const textActionClass =
  "inline-flex min-h-11 items-center rounded-md text-base text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";
// Aviso en rojo que se lee también en modo oscuro; impreso, solo el texto.
export const alertTextClass =
  "w-fit rounded-lg bg-destructive/10 px-2 py-0.5 font-medium text-foreground print:bg-transparent print:p-0 print:font-normal print:text-destructive";
// Filtro en botón redondo; el elegido va lleno.
export function filterPillClass(active: boolean) {
  return `flex min-h-11 flex-shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
    active ? "border-primary bg-primary text-primary-foreground dark:border-foreground" : "border-border bg-card hover:bg-muted"
  }`;
}
// Contenido de una sección a todo el ancho; sus tarjetas directas toman el
// estilo de las demás pantallas (blancas, sin borde ni sombra).
export const sectionContentClass =
  "flex flex-col gap-4 px-4 pb-6 pt-3 md:px-6 [&>.shadow-sm]:rounded-2xl [&>.shadow-sm]:border-0 [&>.shadow-sm]:bg-card [&>.shadow-sm]:shadow-none";
