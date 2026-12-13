import { cn } from "@/lib/utils";

// Etiqueta en píldora de la tienda. "caramel" (segunda mano) lleva texto en
// verde bosque: en blanco o caramelo oscuro no llega a 4.5:1.
export function PillBadge({
  children,
  tone = "surface",
  className,
}: {
  children: React.ReactNode;
  tone?: "surface" | "caramel" | "honey" | "ink" | "plain";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium leading-none",
        tone === "surface" && "bg-pdp-surface text-pdp-ink",
        tone === "caramel" && "bg-pdp-caramel text-pdp-ink",
        tone === "honey" && "bg-pdp-honey text-pdp-ink",
        tone === "ink" && "bg-pdp-ink text-pdp-bg",
        // Sin fondo propio: el que traiga className (p. ej. el tinte de la tarjeta).
        tone === "plain" && "text-pdp-ink",
        className
      )}
    >
      {children}
    </span>
  );
}
