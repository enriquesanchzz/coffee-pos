// Registro de errores del sistema: reglas puras (sin base de datos), para
// el servidor, la pantalla y las pruebas. Ver lib/error-log.ts.

export const ERRORS_HREF = "/administracion/errores";
export const ERROR_RETENTION_DAYS = 90;

export const ERROR_SOURCES = {
  ACCION: "Acción",
  PAGINA: "Página",
  API: "API",
  TAREA: "Tarea de fondo",
  SERVIDOR: "Servidor",
  NAVEGADOR: "Navegador",
} as const;
export type ErrorSource = keyof typeof ERROR_SOURCES;

export function isErrorSource(value: unknown): value is ErrorSource {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ERROR_SOURCES, value);
}

const MAX_MESSAGE = 600;
const MAX_STACK = 4000;

// Quita datos que no deben quedar guardados: contraseñas en URLs de
// conexión, tokens, correos y teléfonos o números largos (pueden ser de
// clientes, en los mensajes de Prisma).
export function redact(text: string): string {
  return text
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1•••@")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, "$1 •••")
    .replace(/\b(token|secret|password|passwd|contrase(?:ñ|n)a|api[_-]?key|key)(["']?\s*[:=]\s*["']?)[^\s"'&,}]+/gi, "$1$2•••")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "•••@•••")
    .replace(/\+?\d[\d\s-]{8,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "•••" : m));
}

function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function cleanMessage(text: string) {
  return clip(redact(text.trim()) || "(sin mensaje)", MAX_MESSAGE);
}

export function cleanStack(text: string | null | undefined) {
  if (!text) return null;
  return clip(redact(text), MAX_STACK);
}

// Lo que se usa para decidir si dos errores "son el mismo": sin números,
// ids ni comillas que cambian de una vez a otra.
export function normalizeForFingerprint(message: string) {
  return message
    .toLowerCase()
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "#")
    .replace(/\bc[a-z0-9]{20,}\b/g, "#")
    .replace(/\d+/g, "#")
    .replace(/(["'`]).*?\1/g, "…")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

// Primer renglón del stack que es código del proyecto (no de Next ni de
// node_modules): ayuda a separar errores con el mismo mensaje.
export function firstAppFrame(stack: string | null | undefined) {
  if (!stack) return "";
  for (const line of stack.split("\n").slice(1)) {
    const t = line.trim();
    if (!t.startsWith("at ") || t.includes("node_modules") || t.includes("node:")) continue;
    return t
      .replace(/\(?(?:file:\/\/)?\/[^\s()]*\/(\.next|app|lib|actions|components)\//, "($1/")
      .replace(/:\d+:\d+\)?$/, "")
      .slice(0, 200);
  }
  return "";
}

export function fingerprintKey(input: { source: ErrorSource; context?: string | null; message: string; stack?: string | null }) {
  return [input.source, input.context ?? "", normalizeForFingerprint(input.message), firstAppFrame(input.stack)].join("|");
}

type Described = { context: string | null; message: string; stack: string | null; error: unknown };

function errorText(err: unknown): { message: string; stack: string | null } {
  if (err instanceof Error) {
    const cause = err.cause instanceof Error ? ` (causa: ${err.cause.message})` : "";
    return { message: `${err.name && err.name !== "Error" ? `${err.name}: ` : ""}${err.message}${cause}`, stack: err.stack ?? null };
  }
  if (typeof err === "string") return { message: err, stack: null };
  try {
    return { message: JSON.stringify(err) ?? String(err), stack: null };
  } catch {
    return { message: String(err), stack: null };
  }
}

// console.error("[whatsapp] pedido", err) → contexto "[whatsapp] pedido",
// mensaje y stack del error.
export function describeConsoleArgs(args: unknown[]): Described | null {
  if (args.length === 0) return null;
  const errorIndex = args.findIndex((a) => a instanceof Error);
  const strings = args.filter((a, i) => i !== errorIndex && typeof a === "string") as string[];
  if (errorIndex >= 0) {
    const { message, stack } = errorText(args[errorIndex]);
    const context = strings.join(" ").replace(/[:\s]+$/, "").trim();
    return { context: context ? clip(context, 120) : null, message, stack, error: args[errorIndex] };
  }
  const [first, ...rest] = args;
  if (typeof first === "string") {
    const m = /^(\[[^\]]{1,40}\][^:]*?):?\s+([\s\S]*)$/.exec(first);
    const tail = rest.map((r) => errorText(r).message).join(" ");
    if (m) return { context: m[1].trim(), message: `${m[2]} ${tail}`.trim(), stack: null, error: null };
    return { context: null, message: `${first} ${tail}`.trim(), stack: null, error: null };
  }
  const { message, stack } = errorText(first);
  return { context: null, message, stack, error: first };
}

// Mensajes de console.error que no son errores del sistema o que ya se
// cuentan por otro lado.
export function shouldIgnore(d: Described) {
  const text = `${d.context ?? ""} ${d.message}`;
  if (/^\s*prisma:/i.test(text)) return true; // Prisma escribe lo mismo que ya se registra
  if (/NEXT_REDIRECT|NEXT_NOT_FOUND|DYNAMIC_SERVER_USAGE/.test(text)) return true;
  if (/^\s*\[registro de errores\]/.test(text)) return true;
  return false;
}

export function sourceFromContext(context: string | null): ErrorSource {
  if (!context) return "SERVIDOR";
  if (context.startsWith("[acción]")) return "ACCION";
  if (context.startsWith("[")) return "TAREA";
  return "SERVIDOR";
}

export function sourceFromRequest(routeType: string, path: string): ErrorSource {
  if (routeType === "route" || path.startsWith("/api/")) return "API";
  if (routeType === "action") return "ACCION";
  return "PAGINA";
}

export function timesLabel(count: number) {
  return count === 1 ? "1 vez" : `${count.toLocaleString("es-MX")} veces`;
}
