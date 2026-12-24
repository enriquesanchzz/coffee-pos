import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import {
  cleanMessage,
  cleanStack,
  describeConsoleArgs,
  ERROR_RETENTION_DAYS,
  fingerprintKey,
  isErrorSource,
  shouldIgnore,
  sourceFromContext,
  sourceFromRequest,
  type ErrorSource,
} from "./error-log-shared";

// Registro de errores del sistema (Administración → Errores).
//
// De dónde llegan:
//   - console.error en el servidor (instrumentation.ts lo envuelve): las
//     acciones (safeAction), las tareas de fondo ([whatsapp], [cajón]…) y
//     las rutas de la API ya escriben ahí sus fallas.
//   - onRequestError de Next: errores al mostrar una página o en una ruta.
//   - El navegador de un empleado con sesión (app/error.tsx).
// Errores iguales se juntan en un renglón (fingerprint) y se cuentan.
// Nunca lanza: si no se puede guardar, solo queda en la consola.

type Input = { source: ErrorSource; context?: string | null; message: string; stack?: string | null; path?: string | null };

type State = { installed: boolean; original: typeof console.error; pausedUntil: number; recent: number[]; claimed: WeakSet<object> };
const g = globalThis as unknown as { __errorLog?: State };
const state: State = (g.__errorLog ??= {
  installed: false,
  original: console.error.bind(console),
  pausedUntil: 0,
  recent: [],
  claimed: new WeakSet(),
});

const MAX_PER_MINUTE = 60;

function allowWrite(now: number) {
  if (now < state.pausedUntil) return false;
  state.recent = state.recent.filter((t) => now - t < 60_000);
  if (state.recent.length >= MAX_PER_MINUTE) return false;
  state.recent.push(now);
  return true;
}

export async function recordSystemError(input: Input) {
  const now = Date.now();
  if (!allowWrite(now)) return;
  try {
    const message = cleanMessage(input.message);
    const stack = cleanStack(input.stack);
    const context = input.context ? cleanMessage(input.context).slice(0, 120) : null;
    const path = input.path ? input.path.split("?")[0].slice(0, 200) : null;
    const fingerprint = createHash("sha1").update(fingerprintKey({ source: input.source, context, message, stack })).digest("hex");
    const at = new Date(now);
    await prisma.systemError.upsert({
      where: { fingerprint },
      create: { fingerprint, source: input.source, context, message, stack, path, firstSeenAt: at, lastSeenAt: at },
      update: {
        count: { increment: 1 },
        lastSeenAt: at,
        message,
        ...(stack ? { stack } : {}),
        ...(path ? { path } : {}),
        // Si vuelve a pasar, deja de estar resuelto.
        resolvedAt: null,
        resolvedById: null,
      },
    });
  } catch (err) {
    // Sin base de datos no hay dónde guardar: se pausa un minuto para no
    // llenar la consola (y no volver a entrar aquí por el mismo error).
    state.pausedUntil = Date.now() + 60_000;
    state.original("[registro de errores] no se pudo guardar:", err instanceof Error ? err.message : err);
  }
}

function claim(err: unknown) {
  if (err && typeof err === "object") {
    if (state.claimed.has(err)) return false;
    state.claimed.add(err);
  }
  return true;
}

// Lo llama instrumentation.ts una vez al arrancar.
export function installConsoleCapture() {
  if (state.installed) return;
  state.installed = true;
  console.error = (...args: unknown[]) => {
    state.original(...args);
    try {
      const d = describeConsoleArgs(args);
      if (!d || shouldIgnore(d)) return;
      // Se espera un momento: si Next también lo manda a onRequestError,
      // ese registro (que trae la ruta) gana y aquí no se duplica.
      setTimeout(() => {
        if (!claim(d.error)) return;
        void recordSystemError({ source: sourceFromContext(d.context), context: d.context, message: d.message, stack: d.stack });
      }, 150).unref?.();
    } catch {
      // Nunca romper console.error.
    }
  };
}

export async function recordRequestError(err: unknown, request: { path: string }, context: { routeType: string; routePath?: string }) {
  if (!claim(err)) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const digest = (err as { digest?: unknown })?.digest;
  if (typeof digest === "string" && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR)/.test(digest)) return;
  await recordSystemError({
    source: sourceFromRequest(context.routeType, request.path),
    context: context.routePath ?? null,
    message: `${e.name && e.name !== "Error" ? `${e.name}: ` : ""}${e.message}`,
    stack: e.stack ?? null,
    path: request.path,
  });
}

// --- Pantalla ---

export type SystemErrorRow = {
  id: string;
  source: ErrorSource;
  context: string | null;
  message: string;
  stack: string | null;
  path: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

export type ErrorStatus = "pendientes" | "resueltos" | "todos";

export async function purgeOldErrors(now = new Date()) {
  const cutoff = new Date(now.getTime() - ERROR_RETENTION_DAYS * 86_400_000);
  const { count } = await prisma.systemError.deleteMany({ where: { lastSeenAt: { lt: cutoff } } });
  return count;
}

export async function listSystemErrors(filter: { status: ErrorStatus; source?: ErrorSource }) {
  await purgeOldErrors();
  const where = {
    ...(filter.status === "pendientes" ? { resolvedAt: null } : filter.status === "resueltos" ? { resolvedAt: { not: null } } : {}),
    ...(filter.source ? { source: filter.source } : {}),
  };
  const [rows, pending, resolved] = await Promise.all([
    prisma.systemError.findMany({ where, orderBy: { lastSeenAt: "desc" }, take: 200, include: { resolvedBy: { select: { name: true } } } }),
    prisma.systemError.count({ where: { resolvedAt: null } }),
    prisma.systemError.count({ where: { resolvedAt: { not: null } } }),
  ]);
  const items: SystemErrorRow[] = rows.map((r) => ({
    id: r.id,
    source: isErrorSource(r.source) ? r.source : "SERVIDOR",
    context: r.context,
    message: r.message,
    stack: r.stack,
    path: r.path,
    count: r.count,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    resolvedBy: r.resolvedBy?.name ?? null,
  }));
  return { items, pending, resolved };
}

// Para el Resumen de Administración: pendientes que pasaron en las últimas 24 h.
export async function countRecentErrors(now = new Date()) {
  const since = new Date(now.getTime() - 86_400_000);
  const rows = await prisma.systemError.findMany({ where: { resolvedAt: null, lastSeenAt: { gte: since } }, select: { count: true } });
  return { kinds: rows.length, times: rows.reduce((s, r) => s + r.count, 0) };
}
