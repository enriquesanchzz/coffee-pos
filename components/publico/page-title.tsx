import { BackButton } from "./back-button";

// Encabezado de una página de la tienda: flecha redonda y título. En el
// celular reemplaza la barra con el nombre del sitio (data-vista, StoreShell).
export function PageTitle({ children, fallbackHref }: { children: React.ReactNode; fallbackHref: string }) {
  return (
    <div data-vista="lista" className="flex items-center gap-3 pb-1 pt-3 md:pt-5">
      <BackButton label="Volver" fallbackHref={fallbackHref} iconOnly className="flex-shrink-0" />
      <h1 className="min-w-0 text-[27px] font-bold leading-8 tracking-[-0.4px] md:text-[40px] md:leading-[44px]">{children}</h1>
    </div>
  );
}

export function storeHomeHref(s: { storeOpen: boolean; storeComingSoon: boolean }) {
  return s.storeOpen || s.storeComingSoon ? "/tienda" : "/registro";
}
