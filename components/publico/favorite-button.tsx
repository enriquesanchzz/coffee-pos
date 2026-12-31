"use client";

import { useState } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStoreFavorites } from "./store-favorites";

// Corazón para guardar un producto en favoritos (área de toque de 44px).
export function FavoriteButton({
  productId,
  productName,
  onToggled,
  className,
  bordered = false,
}: {
  productId: string;
  productName: string;
  onToggled?: (message: string) => void;
  className?: string;
  // Con borde, para fondos claros (detalle del producto).
  bordered?: boolean;
}) {
  const saved = useStoreFavorites((s) => s.ids.includes(productId));
  const toggle = useStoreFavorites((s) => s.toggle);
  // El corazón late solo al tocarlo, no al abrir la página.
  const [touched, setTouched] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Guardar ${productName} en favoritos`}
      onClick={() => {
        const now = toggle(productId);
        setTouched(true);
        onToggled?.(now ? `${productName}: guardado en favoritos.` : `${productName}: quitado de favoritos.`);
      }}
      className={cn("inline-flex h-11 w-11 items-center justify-center rounded-full", className)}
    >
      <span
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-full text-pdp-error",
          bordered && "border border-pdp-border bg-pdp-surface"
        )}
      >
        <Heart
          key={String(saved)}
          className={cn("h-[22px] w-[22px]", saved && "fill-current", touched && "pdp-late")}
          strokeWidth={2}
          aria-hidden="true"
        />
      </span>
    </button>
  );
}
