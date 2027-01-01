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
