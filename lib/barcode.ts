// Códigos de barras de variantes (ProductVariant.barcode). Compartido por
// servidor y navegador.

// Dígito verificador GS1 (EAN-8/UPC-A/EAN-13/GTIN-14).
export function gs1CheckDigit(digitsWithoutCheck: string): number {
  let sum = 0;
  const reversed = digitsWithoutCheck.split("").reverse();
  reversed.forEach((d, i) => {
    sum += Number(d) * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10;
}

// Interno (de uso en tienda): EAN-13 con prefijo 20 — rango GS1 de
// "circulación restringida", que nunca choca con un código de fabricante.
export function generateInternalEan13(random: () => number = Math.random): string {
  let body = "20";
  for (let i = 0; i < 10; i++) body += Math.floor(random() * 10);
  return body + gs1CheckDigit(body);
}

// Normaliza lo capturado (escrito o escaneado): sin espacios; los códigos
// del fabricante pueden traer letras (Code 128), así que solo se validan
// longitud y caracteres, y el dígito verificador si es EAN/UPC numérico.
export function normalizeBarcode(raw: string): { code: string | null; error: string | null } {
  const code = raw.replace(/\s+/g, "").toUpperCase();
  if (!code) return { code: null, error: null };
  if (!/^[0-9A-Z\-.]{4,32}$/.test(code)) {
    return { code: null, error: "El código de barras solo puede llevar letras, números, guiones o puntos (4 a 32)." };
  }
  if (/^\d+$/.test(code) && [8, 12, 13, 14].includes(code.length)) {
    if (gs1CheckDigit(code.slice(0, -1)) !== Number(code.at(-1))) {
      return { code: null, error: "El código no es válido (el dígito verificador no coincide). Revisa que esté completo." };
    }
  }
  return { code, error: null };
}

// ¿Lo que entró por el lector/teclado parece un código de barras (y no una
// búsqueda por nombre)? Con al menos 6 dígitos, o si es exactamente un
// código que ya existe (los internos con letras, Code 128). Antes bastaba
// un dígito: buscar "latte2" + Enter daba "No hay ningún producto con el
// código LATTE2" y borraba la búsqueda (S9).
export function looksLikeBarcode(text: string, isKnownCode?: (code: string) => boolean): boolean {
  const code = text.trim();
  if (!/^[0-9A-Z\-.]{4,32}$/i.test(code)) return false;
  if (isKnownCode?.(code.toUpperCase())) return true;
  return (code.match(/\d/g)?.length ?? 0) >= 6;
}
