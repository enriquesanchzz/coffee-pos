import "server-only";
import { cookies, headers } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import { prisma } from "./prisma";
import { verifySecret } from "./password";
import { clearFailures, isLockedOut, recordFailure, tooManyAttemptsError } from "./rate-limit";
import { DEFAULT_SETTINGS, IDENTIFY_FOR_SALE_PATH } from "./settings-shared";
import { DEFAULT_BRANCH_ID } from "./constants";
import { syncAppTimeZone } from "./settings";

// -----------------------------------------------------------------------
// Sesión real: cookie sellada/firmada con iron-session (no se puede
// falsificar o alterar del lado del cliente) y expiración real.
//
// Login híbrido (decisión de producto, ver docs/CONTINUE.md):
//   - authLevel "pin"      -> login rápido por PIN en el POS/Caja, para
//                             identificar quién opera. El PIN sigue
//                             existiendo por practicidad en un mostrador
//                             compartido, pero ahora se guarda hasheado
//                             (ver lib/password.ts) y se compara sin texto
//                             plano.
//   - authLevel "password" -> login con email+password, exigido solo para
//                             entrar a Administración (editar empleados,
//                             roles, etc. requiere más que un PIN de 4
//                             dígitos tecleado en un equipo compartido).
// Un login "password" es una sesión estrictamente más fuerte: sirve también
// para todo lo que hoy usa getCurrentEmployee() (POS, Caja, Inventario...).
// -----------------------------------------------------------------------

export type AuthLevel = "pin" | "password";

// Sesión vencida, cerrada en otra pestaña o reemplazada por otro empleado:
// safeAction (lib/safe-action.ts) la regresa con `redirectTo` y el cliente
// manda al login con un mensaje claro, en vez de mostrar "El empleado no
// coincide con la sesión activa" sin explicar qué hacer (QA-011).
export class SessionExpiredError extends Error {
  constructor(
    message: string,
    public redirectTo: string = "/?error=sesion"
  ) {
    super(message);
    this.name = "SessionExpiredError";
  }
}

// Valida que el employeeId que manda el cliente sea el de la sesión activa.
export async function assertSessionEmployee(employeeId: string) {
  const sessionEmployeeId = await getSessionEmployeeId();
  if (!sessionEmployeeId) {
    throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  }
  if (sessionEmployeeId !== employeeId) {
    throw new SessionExpiredError(
      "Otro empleado inició sesión en este navegador. La pantalla se actualizará.",
      "/pos"
    );
  }
}

type SessionData = {
  employeeId?: string;
  authLevel?: AuthLevel;
  // Inicio de la sesión (ms) — la duración se valida contra
  // Configuración → Seguridad (sessionHours), no solo con la cookie.
  issuedAt?: number;
  // PIN por venta (Configuración → Seguridad, requirePinPerSale): alguien
  // se identificó (PIN o tarjeta) y todavía no termina su venta. Cobrar,
  // dejar en espera o agregar una ronda lo consumen (consumePosIdentification)
  // y el POS vuelve a preguntar quién atiende.
  posIdentified?: boolean;
  // Sesión de Administración (AdminSession): se valida en cada petición, así
  // se puede cerrar desde Mi cuenta o al desactivar al empleado.
  adminSessionId?: string;
  // Password correcto, falta el código de la verificación en dos pasos.
  mfaPending?: { employeeId: string; at: number; next: string | null };
};

// Minutos para teclear el código después del password.
const MFA_PENDING_MS = 5 * 60 * 1000;
// Cada cuánto se actualiza "última actividad" de la sesión de Administración.
const LAST_SEEN_EVERY_MS = 5 * 60 * 1000;

const sessionOptions: SessionOptions = {
  password: requireSessionSecret(),
  cookieName: process.env.SESSION_COOKIE_NAME || "nomada_pos_session",
  cookieOptions: {
    httpOnly: true,
    sameSite: "lax",
    // "Secure" exige HTTPS — en un despliegue en red local sin TLS (ej. la
    // Mac del café sirviendo por http://192.168.x.x:3000) el navegador
    // descarta la cookie en silencio y la sesión nunca se guarda, aunque
    // el PIN sea correcto. SESSION_COOKIE_SECURE=false en .env lo
    // desactiva para ese caso; por default sigue exigiendo HTTPS en
    // producción (ej. un deploy en la nube con TLS).
    secure: process.env.NODE_ENV === "production" && process.env.SESSION_COOKIE_SECURE !== "false",
    // 12h — cubre un turno; se renueva al reabrir sesión.
    maxAge: 60 * 60 * 12,
  },
};

function requireSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET falta o es muy corto (mínimo 32 caracteres) — ver .env.example."
    );
  }
  return secret;
}

async function getSession(maxAgeSeconds?: number) {
  const options = maxAgeSeconds
    ? { ...sessionOptions, cookieOptions: { ...sessionOptions.cookieOptions, maxAge: maxAgeSeconds } }
    : sessionOptions;
  return getIronSession<SessionData>(await cookies(), options);
}

async function sessionHours() {
  const branch = await prisma.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { sessionHours: true },
  });
  return branch?.sessionHours ?? DEFAULT_SETTINGS.sessionHours;
}

// Sesión de PIN o tarjeta. Las de Administración las crea startAdminSession
// (con su fila en AdminSession).
export async function setSessionEmployee(employeeId: string, authLevel: "pin") {
  const session = await getSession((await sessionHours()) * 60 * 60);
  // Un PIN tecleado sobre una sesión de Administración la reemplaza: se
  // cierra también en la base para que no quede como abierta.
  if (session.adminSessionId) {
    await prisma.adminSession.updateMany({ where: { id: session.adminSessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  session.employeeId = employeeId;
  session.authLevel = authLevel;
  session.issuedAt = Date.now();
  session.adminSessionId = undefined;
  session.mfaPending = undefined;
  // Entrar con PIN, tarjeta o password cuenta como identificarse para la
  // siguiente venta.
  session.posIdentified = true;
  await session.save();
}

// Login de Administración completo (password y, si aplica, código).
export async function startAdminSession(employeeId: string, mfa: boolean) {
  const hours = await sessionHours();
  const h = await headers();
  const row = await prisma.adminSession.create({
    data: {
      employeeId,
      mfa,
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
      userAgent: h.get("user-agent")?.slice(0, 300) || null,
      expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
    },
  });
  const session = await getSession(hours * 60 * 60);
  session.employeeId = employeeId;
  session.authLevel = "password";
  session.issuedAt = Date.now();
  session.adminSessionId = row.id;
  session.mfaPending = undefined;
  session.posIdentified = true;
  await session.save();
  return row.id;
}

export async function getAdminSessionId() {
  return (await getSession()).adminSessionId ?? null;
}

// Cierra las sesiones de Administración de un empleado (todas, o todas
// menos una). Regresa cuántas cerró.
export async function revokeAdminSessions(employeeId: string, exceptId?: string | null) {
  const { count } = await prisma.adminSession.updateMany({
    where: { employeeId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    data: { revokedAt: new Date() },
  });
  return count;
}

export async function setMfaPending(employeeId: string, next: string | null) {
  const session = await getSession();
  session.mfaPending = { employeeId, at: Date.now(), next };
  await session.save();
}

export async function getMfaPending() {
  const pending = (await getSession()).mfaPending;
  if (!pending || Date.now() - pending.at > MFA_PENDING_MS) return null;
  return pending;
}

export async function clearMfaPending() {
  const session = await getSession();
  if (!session.mfaPending) return;
  session.mfaPending = undefined;
  await session.save();
}

// ¿Sigue viva la sesión de Administración de la cookie? Una sesión
// "password" sin fila (anterior a este cambio), cerrada o vencida no vale.
async function adminSessionValid(session: SessionData & { employeeId: string }) {
  if (!session.adminSessionId) return false;
  const row = await prisma.adminSession.findUnique({ where: { id: session.adminSessionId } });
  if (!row || row.employeeId !== session.employeeId || row.revokedAt || row.expiresAt < new Date()) return false;
  if (Date.now() - row.lastSeenAt.getTime() > LAST_SEEN_EVERY_MS) {
    await prisma.adminSession.update({ where: { id: row.id }, data: { lastSeenAt: new Date() } });
  }
  return true;
}

async function requirePinPerSaleSetting() {
  const branch = await prisma.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { requirePinPerSale: true },
  });
  return branch?.requirePinPerSale ?? DEFAULT_SETTINGS.requirePinPerSale;
}

// ¿El POS debe preguntar quién atiende antes de dejar vender?
export async function needsPosIdentification(): Promise<boolean> {
  if (!(await requirePinPerSaleSetting())) return false;
  const session = await getSession();
  return !session.posIdentified;
}

// Para las acciones que arman o cobran una venta (actions/pos.ts).
export async function assertPosIdentified() {
  if (await needsPosIdentification()) {
    throw new SessionExpiredError("Ingresa tu PIN o pasa tu tarjeta para empezar la venta.", IDENTIFY_FOR_SALE_PATH);
  }
}

// Venta terminada (cobrada, dejada en espera o ronda agregada): la siguiente
// la vuelve a identificar quien la atienda.
export async function consumePosIdentification() {
  if (!(await requirePinPerSaleSetting())) return;
  const session = await getSession();
  if (!session.employeeId) return;
  session.posIdentified = false;
  await session.save();
}

export async function clearSession() {
  const session = await getSession();
  session.destroy();
}

export async function getSessionEmployeeId(): Promise<string | null> {
  const session = await getSession();
  if (!session.employeeId) return null;
  // Sesiones anteriores a este cambio no tienen issuedAt: se respetan
  // hasta que expire su cookie.
  if (session.issuedAt && Date.now() - session.issuedAt > (await sessionHours()) * 60 * 60 * 1000) {
    return null;
  }
  // La cookie es autocontenida: sin esto, un empleado desactivado seguía
  // vendiendo/anulando desde la pestaña que ya tenía abierta hasta que la
  // sesión venciera (las Server Actions solo comparaban el id).
  const active = await prisma.employee.findFirst({
    where: { id: session.employeeId, isActive: true },
    select: { id: true },
  });
  if (!active) return null;
  if (session.authLevel === "password" && !(await adminSessionValid(session as SessionData & { employeeId: string }))) {
    return null;
  }
  // Cada página autenticada pasa por aquí: aplica la zona horaria
  // configurada antes de calcular fechas (ver lib/settings.ts).
  await syncAppTimeZone();
  return session.employeeId;
}

export async function getSessionAuthLevel(): Promise<AuthLevel | null> {
  const session = await getSession();
  return session.authLevel ?? null;
}

export async function getCurrentEmployee() {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) return null;

  return prisma.employee.findUnique({
    where: { id: employeeId, isActive: true },
    include: {
      branches: {
        include: { role: { include: { permissions: true } } },
      },
    },
  });
}

// Gate por identidad de rol (no por permiso): Administración y los módulos
// que ahora viven bajo ella (Clientes/Reportes/Compras/Productos/
// Inventario) solo deben ser visibles/accesibles para el rol ADMINISTRADOR
// exacto, sin importar qué permisos granulares tenga alguien más vía
// EmployeePermissionOverride — por eso se resuelve directo del `role.name`
// de EmployeeBranch, no de getEffectivePermissions (lib/permissions.ts).
export function resolveRoleName(
  employee: NonNullable<Awaited<ReturnType<typeof getCurrentEmployee>>>,
  branchId: string
) {
  return employee.branches.find((b) => b.branchId === branchId)?.role.name ?? null;
}

// Para rutas/acciones de Administración: exige que la sesión actual se haya
// iniciado con password (no basta con un PIN). Devuelve el empleado o null.
//
// Si Configuración → Seguridad exige verificación en dos pasos y este
// administrador todavía no la activa, solo deja pasar a Mi cuenta
// (`allowMfaSetup`), donde la activa.
export async function requirePasswordSession({ allowMfaSetup = false }: { allowMfaSetup?: boolean } = {}) {
  const authLevel = await getSessionAuthLevel();
  if (authLevel !== "password") return null;
  const employee = await getCurrentEmployee();
  if (!employee) return null;
  if (!allowMfaSetup && (await mfaSetupRequired(employee))) return null;
  return employee;
}

export async function mfaSetupRequired(employee: { totpEnabledAt: Date | null }) {
  if (employee.totpEnabledAt) return false;
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { requireAdminMfa: true } });
  return branch?.requireAdminMfa ?? false;
}

// Compara contra el conjunto de empleados activos con PIN configurado —
// con hash+salt por fila no hay forma de indexar una búsqueda directa por
// igualdad, pero a esta escala (decenas de empleados por sucursal) es
// trivial recorrerlos. El PIN es único entre empleados activos (lo exige
// actions/employees.ts vía isPinTaken), así que el primer match es el único.
//
// Con límite de intentos fallidos por IP (lib/rate-limit.ts): pasado el
// límite lanza TooManyAttemptsError (lib/rate-limit.ts) en vez de seguir
// comparando.
// Código de tarjeta de empleado (ver Employee.badgeCode y lib/badge.ts):
// "E-" + letras/números. Un PIN son solo dígitos, así que no se confunden.
export function looksLikeBadgeCode(value: string) {
  return /^E-[A-Z0-9]{6,}$/i.test(value.trim());
}

// Solo PIN: se usa también para AUTORIZAR (descuento manual, anulación,
// apertura/cierre de caja, conteos), donde una tarjeta olvidada en el
// mostrador no debe bastar.
export async function findEmployeeByPin(pin: string) {
  if (!pin) return null;
  if (await isLockedOut("pin")) {
    throw await tooManyAttemptsError();
  }

  const match = await matchPin(pin);
  if (match) {
    await clearFailures("pin");
  } else {
    await recordFailure("pin");
  }
  return match;
}

// Para IDENTIFICARSE en el POS (login / quién atiende la venta): PIN o
// código de tarjeta — el lector la "teclea" en el mismo campo. Mismo límite
// de intentos que el PIN.
export async function findEmployeeForLogin(value: string) {
  if (!looksLikeBadgeCode(value)) return findEmployeeByPin(value);
  if (await isLockedOut("pin")) {
    throw await tooManyAttemptsError();
  }
  const match = await prisma.employee.findFirst({
    where: { badgeCode: value.trim().toUpperCase(), isActive: true },
  });
  if (match) {
    await clearFailures("pin");
  } else {
    await recordFailure("pin");
  }
  return match;
}

async function matchPin(pin: string, excludeEmployeeId?: string) {
  const candidates = await prisma.employee.findMany({
    where: {
      isActive: true,
      pin: { not: null },
      ...(excludeEmployeeId ? { id: { not: excludeEmployeeId } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  for (const candidate of candidates) {
    if (await verifySecret(pin, candidate.pin)) {
      return candidate;
    }
  }
  return null;
}

// Para alta/edición de empleados: dos empleados activos con el mismo PIN
// harían que el login por PIN siempre resuelva al primero — el segundo
// nunca podría entrar y sus ventas quedarían a nombre del otro.
export async function isPinTaken(pin: string, excludeEmployeeId?: string) {
  return (await matchPin(pin, excludeEmployeeId)) !== null;
}

export async function findEmployeeByEmailPassword(email: string, password: string) {
  if (!email || !password) return null;
  if (await isLockedOut("password")) {
    throw await tooManyAttemptsError();
  }

  const employee = await prisma.employee.findFirst({
    // Sin distinguir mayúsculas: en celular el teclado capitaliza la primera
    // letra y "Ana@…" no entraba (QA-010).
    where: { email: { equals: email.trim(), mode: "insensitive" }, isActive: true },
  });
  const valid = employee ? await verifySecret(password, employee.passwordHash) : false;

  if (!valid) {
    await recordFailure("password");
    return null;
  }
  await clearFailures("password");
  return employee;
}
