"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { IdCard, Menu, MessageCircle, ShoppingBag, Store, UserPlus, X } from "lucide-react";
import { categoryBadge } from "@/lib/store-look";
import { cn } from "@/lib/utils";

// Menú del encabezado de la tienda (☰): tienda y sus categorías, carrito,
// tarjeta, contacto y avisos. <dialog> nativo (sin Radix): atrapa el foco,
// cierra con Escape y al tocar fuera del panel.
export function StoreMenu({
  storeEnabled,
  signupEnabled,
  signedIn,
  cardHref,
  categories,
  whatsapp,
}: {
  storeEnabled: boolean;
  signupEnabled: boolean;
  signedIn: boolean;
  cardHref: string;
  categories: string[];
  whatsapp: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();

  // Al navegar desde el menú, se cierra.
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  const close = () => dialog.current?.close();
  const item =
    "flex min-h-12 items-center gap-3 rounded-[14px] px-3 text-base font-medium text-pdp-ink hover:bg-pdp-bg focus-visible:bg-pdp-bg";
  const small = "flex min-h-11 items-center rounded-[14px] px-3 text-sm text-pdp-text-2 hover:bg-pdp-bg hover:text-pdp-ink";

  // Varias categorías de segunda mano se muestran como una sola etiqueta.
  const seen = new Set<string>();
  const categoryLinks = categories.filter((c) => {
    const label = categoryBadge(c);
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label="Menú"
        aria-haspopup="dialog"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-pdp-surface hover:text-pdp-honey"
      >
        <Menu className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Menú"
        onClick={(e) => {
          // Toque en el fondo (fuera del panel): cierra.
          if (e.target === e.currentTarget) close();
        }}
        className={cn(
          "pdp pdp-light m-0 ml-auto h-dvh max-h-none w-[min(22rem,88vw)] max-w-none bg-pdp-surface p-0 text-pdp-ink",
          "backdrop:bg-black/40"
        )}
      >
        <div
          className="flex h-full flex-col overflow-y-auto px-3 pb-6 pt-3"
          onClick={(e) => {
            // Un link a la misma página (otra categoría) no cambia la ruta: se cierra aquí.
            if ((e.target as HTMLElement).closest("a")) close();
          }}
        >
          <div className="flex items-center justify-between pl-3">
            <p className="text-lg font-semibold">Menú</p>
            <button
              type="button"
              onClick={close}
              aria-label="Cerrar menú"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-pdp-bg"
            >
              <X className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Menú de la tienda" className="mt-2 flex flex-col gap-1">
            {storeEnabled && (
              <>
                <Link href="/tienda" className={item}>
                  <Store className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                  Tienda
                </Link>
                {categoryLinks.length > 0 && (
                  <ul aria-label="Categorías" className="mb-1 ml-8 flex flex-col">
                    {categoryLinks.map((c) => (
                      <li key={c}>
                        <Link href={`/tienda?${new URLSearchParams({ categoria: c })}`} className={small}>
                          {categoryBadge(c)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href="/tienda/carrito" className={item}>
                  <ShoppingBag className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                  Mi carrito
                </Link>
              </>
            )}
            <Link href={cardHref} className={item}>
              <IdCard className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
              {signedIn ? "Mi cuenta y tarjeta" : "Mi tarjeta"}
            </Link>
            {!signedIn && signupEnabled && (
              <Link href="/registro" className={item}>
                <UserPlus className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                Crear mi tarjeta
              </Link>
            )}
            {whatsapp && (
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={item}>
                <MessageCircle className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                Escríbenos por WhatsApp
              </a>
            )}
          </nav>

          <div className="mt-auto flex flex-col border-t border-pdp-border pt-3">
            <Link href="/privacidad" className={small}>
              Aviso de privacidad
            </Link>
            <Link href="/terminos" className={small}>
              Términos y cambios
            </Link>
          </div>
        </div>
      </dialog>
    </>
  );
}
