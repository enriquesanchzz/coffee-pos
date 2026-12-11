// Textos de las páginas públicas (tienda, tarjeta, aviso, términos) que
// usan tanto el servidor como el navegador. Sin "server-only".

// "Última pieza" / "Quedan 3" (antes decía "Quedan 1").
export function stockLabel(available: number): string {
  if (available <= 0) return "Agotado";
  if (available === 1) return "Última pieza";
  return `Quedan ${available}`;
}

export function onlyLeftLabel(available: number): string {
  return available === 1 ? "Solo queda 1." : `Solo quedan ${available}.`;
}

// Link a Google Maps con el domicilio (recoger en tienda, pie de página).
export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// Domicilio en mayúsculas sostenidas ("MELCHOR OCAMPO 324") a tipo título.
// Si ya trae minúsculas se respeta tal cual.
export function displayAddress(address: string): string {
  if (address !== address.toUpperCase()) return address;
  const small = new Set(["de", "del", "la", "las", "los", "y", "en"]);
  return address
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
}

// Descripciones pegadas sin saltos de línea: "…de juego.Cuidado dental: …"
// → un párrafo por punto. Detecta "punto pegado a una mayúscula" y los
// encabezados "Algo:" que quedaron unidos; respeta los saltos que sí hay.
export function descriptionBlocks(text: string): { heading: string | null; body: string }[] {
  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/([.!?…)])(?=[A-ZÁÉÍÓÚÑ¡¿])/g, "$1\n")
    .replace(/[ \t]{2,}(?=[A-ZÁÉÍÓÚÑ¡¿][^.\n:]{1,40}:)/g, "\n");
  return normalized
    .split(/\n+/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean)
    .map((line) => {
      const m = /^([A-ZÁÉÍÓÚÑ¡¿][^.:\n]{1,40}):\s*(.*)$/.exec(line);
      return m ? { heading: m[1], body: m[2] } : { heading: null, body: line };
    });
}

// Meta descripción (Google, WhatsApp, Facebook) de una ficha: primeras
// ~155 letras de la descripción, o el nombre y precio.
export function metaDescription(text: string | null, fallback: string): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (!flat) return fallback;
  if (flat.length <= 155) return flat;
  return `${flat.slice(0, 152).replace(/\s+\S*$/, "")}…`;
}
