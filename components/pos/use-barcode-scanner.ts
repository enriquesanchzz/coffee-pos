"use client";

import { useEffect, useRef } from "react";
import { looksLikeBarcode } from "@/lib/barcode";

// Lector de código de barras tipo teclado: escribe el código completo en
// milisegundos y termina con Enter. Se distingue del tecleo humano por la
// velocidad entre teclas. Solo escucha sin campo enfocado o en el buscador
// del menú (data-scan-target="catalog"); en otros campos (PIN, efectivo,
// notas) no interfiere. En el buscador, teclear el código completo a mano +
// Enter también cuenta. onScan regresa true si lo manejó (se cancela el
// Enter).
const MAX_GAP_MS = 60;

// isKnownCode: ¿es un código que ya existe? (cuenta aunque tenga menos de 6
// dígitos, ver looksLikeBarcode).
export function useBarcodeScanner(
  onScan: (code: string) => boolean,
  enabled = true,
  isKnownCode?: (code: string) => boolean
) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const isKnownRef = useRef(isKnownCode);
  isKnownRef.current = isKnownCode;

  useEffect(() => {
    if (!enabled) return;
    let buffer = "";
    let last = 0;
    function onKeyDown(e: KeyboardEvent) {
      // Confirmando al cliente: lo que se escanea es su tarjeta, no un
      // producto (customer-confirm.tsx).
      if (document.body.dataset.lectorTarjeta) {
        buffer = "";
        return;
      }
      const target = e.target as HTMLElement | null;
      const isSearch = target instanceof HTMLInputElement && target.dataset.scanTarget === "catalog";
      const editable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);
      if (editable && !isSearch) {
        buffer = "";
        return;
      }
      if (e.key === "Enter") {
        const typed = isSearch ? (target as HTMLInputElement).value.trim() : "";
        const code = buffer.length >= 6 ? buffer : typed;
        buffer = "";
        if (code && looksLikeBarcode(code, isKnownRef.current) && onScanRef.current(code)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (e.key.length !== 1) return;
      const now = performance.now();
      if (now - last > MAX_GAP_MS) buffer = "";
      buffer += e.key;
      last = now;
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}
