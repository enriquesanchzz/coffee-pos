import { cn } from "@/lib/utils";

// Foto de producto sobre el color de su categoría. Con recorte
// (lib/photo-cutouts.ts) el producto va sin fondo encima del color; sin
// recorte, la foto llena el cuadro. Nunca se tiñe ni deja un cuadro blanco
// flotando. El tamaño y las esquinas los pone quien la usa.
export function ProductPhoto({
  url,
  cutout,
  alt = "",
  // Aire alrededor del producto recortado.
  pad = "p-3",
  className,
  ...img
}: {
  url: string;
  cutout?: string | null;
  alt?: string;
  pad?: string;
  className?: string;
} & Omit<React.ComponentProps<"img">, "src" | "alt" | "className">) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...img} src={cutout ?? url} alt={alt} className={cn("h-full w-full", cutout ? cn("object-contain", pad) : "object-cover", className)} />
  );
}
