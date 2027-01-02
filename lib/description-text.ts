// Descripción de un producto con formato sencillo (como en WhatsApp o
// Markdown): # títulos, **negritas**, *cursivas*, listas con - o • y listas
// numeradas. Devuelve datos, no HTML: lo que escriba quien administra nunca se
// interpreta como código. Lo dibuja components/publico/product-description.tsx.

export type Inline = { text: string; bold?: boolean; italic?: boolean };
export type DescriptionBlock =
  | { kind: "heading"; text: Inline[] }
  | { kind: "paragraph"; text: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] };

const BULLET = /^(?:[-•*·▪◦–]|✅|✔️?)\s+(.*)$/;
const NUMBERED = /^\d{1,2}[.)]\s+(.*)$/;
const LABEL = /^([A-ZÁÉÍÓÚÑ¡¿][^.:\n*_]{1,40}):\s+(.+)$/;

// Textos pegados sin saltos de línea ("…de juego.Cuidado dental: …"): un
// renglón por punto. Los saltos que sí hay se respetan.
function lines(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/([.!?…)])(?=[A-ZÁÉÍÓÚÑ¡¿])/g, "$1\n")
    .replace(/[ \t]{2,}(?=[A-ZÁÉÍÓÚÑ¡¿][^.\n:]{1,40}:)/g, "\n")
    .split("\n")
    .map((line) => line.trim());
}

export function inlineText(text: string): Inline[] {
  const out: Inline[] = [];
  const push = (part: Inline) => part.text && out.push(part);
  const pattern = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1|(?<![\p{L}\d*_])([*_])(?=[^\s*_])([^*_\n]+?)(?<=\S)\3(?![\p{L}\d*_])/gu;
  let from = 0;
  for (const m of text.matchAll(pattern)) {
    push({ text: text.slice(from, m.index) });
    push(m[1] ? { text: m[2].replace(/[*_]{1,2}/g, ""), bold: true } : { text: m[4], italic: true });
    from = m.index + m[0].length;
  }
  push({ text: text.slice(from) });
  return out;
}

// "*Suave y calientita:* texto" o "Cuidado: texto": la etiqueta en negritas.
function labelled(line: string): Inline[] {
  const starred = /^([*_]{1,2})([^*_\n]{2,60}?):?\1:?\s+(.+)$/.exec(line);
  if (starred && line.slice(0, line.length - starred[3].length).includes(":")) {
    return [{ text: `${starred[2]}:`, bold: true }, { text: " " }, ...inlineText(starred[3])];
  }
  const label = LABEL.exec(line);
  return label ? [{ text: `${label[1]}:`, bold: true }, { text: " " }, ...inlineText(label[2])] : inlineText(line);
}

// Título: "# Algo", un renglón solo en negritas, una pregunta corta o "Algo:".
function headingOf(line: string): string | null {
  const hash = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
  if (hash) return hash[1].replace(/\*\*|__/g, "");
  const whole = /^([*_]{1,2})([^*_]{2,70})\1:?$/.exec(line);
  if (whole) return whole[2].replace(/:$/, "");
  if (/^¿[^?]{2,68}\?$/.test(line)) return line;
  const label = /^([A-ZÁÉÍÓÚÑ¡¿][^.:]{1,40}):$/.exec(line);
  return label ? label[1] : null;
}

export function descriptionBlocks(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  const addItem = (ordered: boolean, item: string) => {
    const last = blocks.at(-1);
    if (last?.kind === "list" && last.ordered === ordered) last.items.push(labelled(item));
    else blocks.push({ kind: "list", ordered, items: [labelled(item)] });
  };
  for (const line of lines(text)) {
    if (!line || /^([-*_])\1{2,}$/.test(line)) continue;
    const heading = headingOf(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (heading) blocks.push({ kind: "heading", text: inlineText(heading) });
    else if (bullet) addItem(false, bullet[1]);
    else if (numbered) addItem(true, numbered[1]);
    else blocks.push({ kind: "paragraph", text: labelled(line) });
  }
  return blocks;
}

// Sin marcas, para Google y WhatsApp.
export function plainDescription(text: string): string {
  const flat = (parts: Inline[]) => parts.map((p) => p.text).join("");
  return descriptionBlocks(text)
    .flatMap((b) => (b.kind === "list" ? b.items.map(flat) : [flat(b.text)]))
    .join(" ");
}
