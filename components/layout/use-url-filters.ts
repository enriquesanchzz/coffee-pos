"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Filtros de una lista que ya está completa en el navegador: se aplican al
// tocarlos y quedan en la dirección, sin volver a pedir la página.
export function useUrlFilters<T extends Record<string, string>>(defaults: T) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [values, setValues] = useState<T>(() => {
    const initial: Record<string, string> = {};
    for (const key of Object.keys(defaults)) initial[key] = searchParams?.get(key) ?? defaults[key];
    return initial as T;
  });
  function update(changes: Partial<T>) {
    const next = { ...values, ...changes };
    setValues(next);
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(next)) {
      if (value.trim()) params.set(key, value.trim());
      else params.delete(key);
    }
    window.history.replaceState(null, "", params.size ? `${pathname}?${params}` : pathname!);
  }
  return [values, update] as const;
}
