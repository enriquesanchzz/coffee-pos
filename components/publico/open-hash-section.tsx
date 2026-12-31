"use client";

import { useEffect } from "react";

// Términos: si el enlace apunta a una sección plegada (#lealtad), se abre y
// queda a la vista.
export function OpenHashSection() {
  useEffect(() => {
    function open() {
      const target = document.getElementById(window.location.hash.slice(1));
      if (!(target instanceof HTMLDetailsElement)) return;
      target.open = true;
      target.scrollIntoView();
    }
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
