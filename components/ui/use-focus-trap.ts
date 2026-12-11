"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Modal que no se puede cerrar (p. ej. "¿Quién atiende esta venta?"): el
// resto de la página queda `inert` (ni foco ni clics ni lector de
// pantalla) y Tab / Shift+Tab ciclan solo dentro del panel. Al desmontar
// se restaura todo. Auditoría dic 2026, H6.
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    const panel = ref.current;
    if (!active || !panel) return;

    // Hermanos de cada ancestro hasta <body>: todo lo que no es el diálogo.
    const madeInert: HTMLElement[] = [];
    let node: HTMLElement | null = panel;
    while (node && node !== document.body) {
      const parent: HTMLElement | null = node.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert && sibling.tagName !== "SCRIPT") {
          sibling.inert = true;
          madeInert.push(sibling);
        }
      }
      node = parent;
    }

    function items() {
      return Array.from(panel!.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Tab") return;
      const list = items();
      if (list.length === 0) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const current = document.activeElement;
      if (e.shiftKey && (current === first || !panel!.contains(current))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (current === last || !panel!.contains(current))) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    if (!panel.contains(document.activeElement)) (items()[0] ?? panel).focus();

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      for (const el of madeInert) el.inert = false;
    };
  }, [ref, active]);
}
