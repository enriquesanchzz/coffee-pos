// Limpieza de clientes (Clientes → Limpieza): etiquetas, detección de
// duplicados e importación desde un archivo CSV. Reglas puras, sin imports
// de servidor: las usan la pantalla, las acciones y las pruebas unitarias.
import { normalizeSearch } from "./search";
import { normalizeEmail, normalizePhoneMx } from "./validation";

export const CUSTOMER_CLEANUP_HREF = "/clientes/limpieza";
export const TAG_MAX_LENGTH = 30;
export const TAGS_PER_CUSTOMER = 10;
export const IMPORT_MAX_ROWS = 2000;

// ---------------------------------------------------------------- Etiquetas

export function normalizeTag(raw: string) {
  return raw.trim().replace(/\s+/g, " ").toLowerCase().slice(0, TAG_MAX_LENGTH);
}

// "Mayoreo, vecino ; VIP" → ["mayoreo", "vecino", "vip"]
export function parseTags(raw: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw.split(/[,;|]/);
  const out: string[] = [];
  for (const part of parts) {
    const tag = normalizeTag(part);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  if (out.length > TAGS_PER_CUSTOMER) throw new Error(`Máximo ${TAGS_PER_CUSTOMER} etiquetas por cliente.`);
  return out;
}

export function mergeTags(a: string[], b: string[]) {
  return [...new Set([...a, ...b])].slice(0, TAGS_PER_CUSTOMER);
}

// ---------------------------------------------------------------- Duplicados

export type DuplicateCandidate = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  birthDate: string | null; // YYYY-MM-DD
};

export type DuplicateReason = "telefono" | "email" | "nombre_cumple" | "nombre";

export const DUPLICATE_REASON_LABELS: Record<DuplicateReason, string> = {
  telefono: "Mismo teléfono",
  email: "Mismo email",
  nombre_cumple: "Mismo nombre y cumpleaños",
  nombre: "Mismo nombre",
};

const REASON_ORDER: DuplicateReason[] = ["telefono", "email", "nombre_cumple", "nombre"];

export type DuplicatePair = { a: string; b: string; reasons: DuplicateReason[] };

export function nameKey(name: string) {
  return normalizeSearch(name).replace(/[^a-z0-9ñ ]/g, " ").replace(/\s+/g, " ").trim();
}

// Últimos 10 dígitos: "+52 1 33…" y "33…" son el mismo número.
export function phoneKey(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

// Parejas de posibles duplicados, las más seguras primero. Un nombre de una
// sola palabra ("Ana") no cuenta: hay demasiadas Anas distintas.
export function findDuplicatePairs(customers: DuplicateCandidate[], dismissed: Set<string> = new Set()): DuplicatePair[] {
  const pairs = new Map<string, DuplicatePair>();
  const add = (ids: string[], reason: DuplicateReason) => {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = [ids[i], ids[j]].sort();
        const key = `${a}|${b}`;
        if (dismissed.has(key)) continue;
        const pair = pairs.get(key) ?? { a, b, reasons: [] };
        if (!pair.reasons.includes(reason)) pair.reasons.push(reason);
        pairs.set(key, pair);
      }
    }
  };
  const group = (keyOf: (c: DuplicateCandidate) => string | null, reason: DuplicateReason) => {
    const byKey = new Map<string, string[]>();
    for (const c of customers) {
      const key = keyOf(c);
      if (!key) continue;
      byKey.set(key, [...(byKey.get(key) ?? []), c.id]);
    }
    for (const ids of byKey.values()) if (ids.length > 1 && ids.length <= 6) add(ids, reason);
  };
  group((c) => phoneKey(c.phone), "telefono");
  group((c) => (c.email ? c.email.trim().toLowerCase() : null), "email");
  const fullName = (c: DuplicateCandidate) => {
    const key = nameKey(c.name);
    return key.includes(" ") ? key : null;
  };
  group((c) => (c.birthDate && fullName(c) ? `${fullName(c)}|${c.birthDate}` : null), "nombre_cumple");
  group(fullName, "nombre");
  const rank = (p: DuplicatePair) => Math.min(...p.reasons.map((r) => REASON_ORDER.indexOf(r)));
  for (const p of pairs.values()) p.reasons.sort((x, y) => REASON_ORDER.indexOf(x) - REASON_ORDER.indexOf(y));
  // "Mismo nombre y cumpleaños" ya implica "mismo nombre".
  for (const p of pairs.values()) if (p.reasons.includes("nombre_cumple")) p.reasons = p.reasons.filter((r) => r !== "nombre");
  return [...pairs.values()].sort((x, y) => rank(x) - rank(y));
}

export const pairKey = (a: string, b: string) => [a, b].sort().join("|");

// ---------------------------------------------------------------- Importar

// CSV sencillo con comillas (lo que exporta Excel, Google Sheets o Numbers).
// Separador: coma, punto y coma o tabulador, el que más aparezca en la
// primera línea.
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.sort((x, y) => y[1] - x[1])[0][1] > 0 ? counts[0][0] : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export type ImportColumn = "name" | "phone" | "email" | "birthDate" | "tags" | "address";

const HEADER_ALIASES: Record<ImportColumn, string[]> = {
  name: ["nombre", "nombre completo", "cliente", "name"],
  phone: ["telefono", "tel", "celular", "whatsapp", "movil", "phone"],
  email: ["email", "correo", "correo electronico", "e-mail", "mail"],
  birthDate: ["cumpleanos", "cumple", "fecha de nacimiento", "nacimiento", "birthday", "birthdate"],
  tags: ["etiquetas", "etiqueta", "tags", "grupo"],
  address: ["domicilio", "direccion", "address"],
};

export function mapHeaders(header: string[]): Partial<Record<ImportColumn, number>> {
  const map: Partial<Record<ImportColumn, number>> = {};
  header.forEach((cell, index) => {
    const key = normalizeSearch(cell).replace(/[^a-z0-9 -]/g, "").trim();
    for (const [column, aliases] of Object.entries(HEADER_ALIASES) as [ImportColumn, string[]][]) {
      if (map[column] === undefined && aliases.includes(key)) map[column] = index;
    }
  });
  return map;
}

// 1990-05-21, 21/05/1990, 21-05-1990 o 21/5/90 → "1990-05-21".
export function parseBirthDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  let y: number, m: number, d: number;
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
  } else throw new Error(`Fecha "${value}" no reconocida (usa DD/MM/AAAA).`);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 1900 || date > new Date()) {
    throw new Error(`Fecha "${value}" no válida.`);
  }
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export type ExistingContact = { id: string; name: string; phone: string | null; email: string | null };

export type ImportRow = {
  line: number; // renglón del archivo (1 = encabezados)
  name: string;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  address: string | null;
  tags: string[];
} & (
  | { status: "nuevo" }
  | { status: "existe"; existingId: string; existingName: string }
  | { status: "error"; error: string }
);

export type ImportPlan = { rows: ImportRow[]; missingName: boolean; counts: Record<ImportRow["status"], number> };

// Revisa cada renglón sin guardar nada. Un renglón cuyo teléfono o email ya
// existe no se duplica: solo se le agregan las etiquetas (y datos vacíos).
export function planCustomerImport(text: string, existing: ExistingContact[], extraTags: string[] = []): ImportPlan {
  const table = parseCsv(text);
  if (table.length < 2) throw new Error("El archivo no tiene clientes: la primera fila son los encabezados (Nombre, Teléfono, Email…).");
  if (table.length - 1 > IMPORT_MAX_ROWS) throw new Error(`Máximo ${IMPORT_MAX_ROWS} clientes por archivo.`);
  const columns = mapHeaders(table[0]);
  const counts = { nuevo: 0, existe: 0, error: 0 };
  if (columns.name === undefined) return { rows: [], missingName: true, counts };
  const byPhone = new Map(existing.filter((c) => phoneKey(c.phone)).map((c) => [phoneKey(c.phone)!, c]));
  const byEmail = new Map(existing.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c]));
  const seenPhones = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const cell = (row: string[], column: ImportColumn) => {
    const index = columns[column];
    return index === undefined ? "" : (row[index] ?? "").trim();
  };
  const rows: ImportRow[] = table.slice(1).map((row, i) => {
    const line = i + 2;
    const base = { line, name: cell(row, "name").replace(/\s+/g, " "), phone: null, email: null, birthDate: null, address: cell(row, "address") || null, tags: [] as string[] };
    try {
      if (!base.name) throw new Error("Falta el nombre.");
      if (base.name.length > 120) throw new Error("El nombre es muy largo.");
      const phone = normalizePhoneMx(cell(row, "phone"));
      const email = normalizeEmail(cell(row, "email"));
      const birthDate = parseBirthDate(cell(row, "birthDate"));
      const tags = parseTags([...parseTags(cell(row, "tags")), ...extraTags]);
      if (phone && seenPhones.has(phone)) throw new Error(`Teléfono repetido en el archivo (renglón ${seenPhones.get(phone)}).`);
      if (email && seenEmails.has(email)) throw new Error(`Email repetido en el archivo (renglón ${seenEmails.get(email)}).`);
      if (phone) seenPhones.set(phone, line);
      if (email) seenEmails.set(email, line);
      const full = { ...base, phone, email, birthDate, tags };
      const byThisPhone = phone ? byPhone.get(phone) : undefined;
      const byThisEmail = email ? byEmail.get(email) : undefined;
      if (byThisPhone && byThisEmail && byThisPhone.id !== byThisEmail.id) {
        throw new Error(`El teléfono es de ${byThisPhone.name} y el email de ${byThisEmail.name}: fusiónalos primero.`);
      }
      const match = byThisPhone ?? byThisEmail ?? null;
      if (match) {
        counts.existe++;
        return { ...full, status: "existe" as const, existingId: match.id, existingName: match.name };
      }
      counts.nuevo++;
      return { ...full, status: "nuevo" as const };
    } catch (err) {
      counts.error++;
      return { ...base, status: "error" as const, error: err instanceof Error ? err.message : "Renglón no válido." };
    }
  });
  return { rows, missingName: false, counts };
}
