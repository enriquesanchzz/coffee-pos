import "server-only";
import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { hashSecret, verifySecret } from "./password";
import { clearFailures, isLockedOut, recordFailure } from "./rate-limit";
import { normalizePhoneMx } from "./validation";
import { passwordProblem } from "./customer-account-rules";

// Cuenta del cliente en la tienda en línea: teléfono + contraseña.
//
// - La sesión es una cookie sellada propia (pdp_cliente), separada de la de
//   empleados (lib/session.ts): entrar como cliente no da acceso a nada del
//   POS, y la puerta pública (server.js) solo deja pasar /cuenta y
//   /api/cuenta/*.
// - sessionVersion (customers) va dentro de la cookie: cambiar la
//   contraseña la sube y cierra las sesiones abiertas en otros celulares.
// - Contraseña: la crea el cliente al registrarse, desde su tarjeta (si aún
//   no tiene) o con un link de un solo uso que genera caja (olvidó la
//   contraseña o ya era cliente de caja).

export class AccountError extends Error {}

const SESSION_DAYS = 180;
export const PASSWORD_LINK_DAYS = 7;
const LOGIN_SCOPE = "cliente-entrar";
export const BAD_LOGIN_MESSAGE = "Teléfono o contraseña incorrectos.";

type CustomerSessionData = { customerId?: string; version?: number };

function sessionOptions(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) throw new Error("SESSION_SECRET falta o es muy corto (mínimo 32 caracteres).");
  return {
    password,
    cookieName: "pdp_cliente",
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      // Igual que la sesión de empleados (lib/session.ts).
      secure: process.env.NODE_ENV === "production" && process.env.SESSION_COOKIE_SECURE !== "false",
      maxAge: SESSION_DAYS * 24 * 60 * 60,
      path: "/",
    },
  };
}

async function session() {
  return getIronSession<CustomerSessionData>(await cookies(), sessionOptions());
}

export type SignedInCustomer = { id: string; name: string; phone: string | null; cardCode: string | null };

// Cliente con sesión válida (cookie y versión vigentes), o null.
export async function getSignedInCustomer(): Promise<SignedInCustomer | null> {
  const s = await session();
  if (!s.customerId) return null;
  const customer = await prisma.customer.findUnique({
    where: { id: s.customerId },
    select: { id: true, name: true, phone: true, sessionVersion: true, passwordHash: true, loyaltyCard: { select: { code: true } } },
  });
  if (!customer || !customer.passwordHash || customer.sessionVersion !== s.version) return null;
  return { id: customer.id, name: customer.name, phone: customer.phone, cardCode: customer.loyaltyCard?.code ?? null };
}

export async function startCustomerSession(customerId: string, version: number) {
  const s = await session();
  s.customerId = customerId;
  s.version = version;
  await s.save();
}

export async function endCustomerSession() {
  const s = await session();
  s.destroy();
}

// --- Entrar ----------------------------------------------------------------

// Intentos fallidos por teléfono (además del límite por IP de
// lib/rate-limit.ts): frena que se adivine la contraseña de una cuenta
// desde muchas IPs. En memoria del proceso, como el resto de los límites.
const PHONE_WINDOW_MS = 60 * 60 * 1000;
const PHONE_MAX_FAILURES = 10;
const phoneFailures = new Map<string, number[]>();

function phoneLocked(phone: string, now: number) {
  const recent = (phoneFailures.get(phone) ?? []).filter((t) => now - t < PHONE_WINDOW_MS);
  phoneFailures.set(phone, recent);
  return recent.length >= PHONE_MAX_FAILURES;
}

// Hash de relleno: si el teléfono no existe se verifica contra esto, para
// que la respuesta tarde lo mismo y no delate quién es cliente.
let dummyHash: Promise<string> | null = null;

export async function signInCustomer(input: { phone?: unknown; password?: unknown }) {
  const password = typeof input.password === "string" ? input.password : "";
  let phone: string | null = null;
  try {
    phone = normalizePhoneMx(typeof input.phone === "string" ? input.phone : "", "Tu teléfono");
  } catch {
    phone = null;
  }
  if (!phone || !password) throw new AccountError("Escribe tu teléfono y tu contraseña.");

  if (await isLockedOut(LOGIN_SCOPE)) throw new AccountError("Demasiados intentos. Espera unos minutos e intenta de nuevo.");
  const now = Date.now();
  if (phoneLocked(phone, now)) throw new AccountError("Demasiados intentos con este teléfono. Intenta más tarde o escríbenos por WhatsApp.");

  const customer = await prisma.customer.findUnique({
    where: { phone },
    select: { id: true, passwordHash: true, sessionVersion: true },
  });
  dummyHash ??= hashSecret(randomBytes(16).toString("hex"));
  const ok = await verifySecret(password, customer?.passwordHash ?? (await dummyHash));
  if (!customer || !customer.passwordHash || !ok) {
    await recordFailure(LOGIN_SCOPE);
    phoneFailures.set(phone, [...(phoneFailures.get(phone) ?? []), now]);
    if (phoneFailures.size > 5000) phoneFailures.clear();
    throw new AccountError(BAD_LOGIN_MESSAGE);
  }
  await clearFailures(LOGIN_SCOPE);
  phoneFailures.delete(phone);
  await startCustomerSession(customer.id, customer.sessionVersion);
}

// --- Contraseña --------------------------------------------------------------

function checkPassword(password: unknown, phone: string | null): string {
  if (typeof password !== "string") throw new AccountError("Escribe una contraseña.");
  const problem = passwordProblem(password, phone);
  if (problem) throw new AccountError(problem);
  return password;
}

// Guarda la contraseña, cierra las demás sesiones y deja esta abierta.
async function setPasswordAndSignIn(customerId: string, password: string, extra?: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  const hash = await hashSecret(password);
  const updated = await prisma.$transaction(async (tx) => {
    await extra?.(tx);
    return tx.customer.update({
      where: { id: customerId },
      data: { passwordHash: hash, passwordSetAt: new Date(), sessionVersion: { increment: 1 } },
      select: { id: true, sessionVersion: true },
    });
  });
  await startCustomerSession(updated.id, updated.sessionVersion);
}

export function hashLinkToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Contraseña desde un link de caja (un solo uso, vence en 7 días).
export async function setPasswordWithLink(input: { token?: unknown; password?: unknown }) {
  const token = typeof input.token === "string" ? input.token : "";
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) throw new AccountError("Este link no es válido. Pídenos uno nuevo por WhatsApp.");
  const link = await prisma.customerPasswordLink.findUnique({
    where: { tokenHash: hashLinkToken(token) },
    select: { id: true, customerId: true, expiresAt: true, usedAt: true, customer: { select: { phone: true } } },
  });
  if (!link || link.usedAt || link.expiresAt < new Date()) {
    throw new AccountError("Este link ya no sirve (se usó o venció). Pídenos uno nuevo por WhatsApp.");
  }
  const password = checkPassword(input.password, link.customer.phone);
  await setPasswordAndSignIn(link.customerId, password, async (tx) => {
    // Marcarlo usado dentro de la transacción: dos envíos a la vez, gana uno.
    const used = await tx.customerPasswordLink.updateMany({ where: { id: link.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) throw new AccountError("Este link ya se usó. Pídenos uno nuevo por WhatsApp.");
  });
}

// Primera contraseña desde la tarjeta: quien tiene el link de la tarjeta ya
// ve todo lo de la cuenta, así que puede crearla, pero solo si aún no hay.
// Para cambiarla después: con sesión (la actual) o con un link de caja.
export async function setFirstPasswordFromCard(input: { cardCode?: unknown; password?: unknown }) {
  const code = typeof input.cardCode === "string" ? input.cardCode : "";
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(code)) throw new AccountError("No encontramos tu tarjeta.");
  const card = await prisma.loyaltyCard.findUnique({
    where: { code },
    select: { customerId: true, customer: { select: { phone: true, passwordHash: true } } },
  });
  if (!card) throw new AccountError("No encontramos tu tarjeta.");
  if (card.customer.passwordHash) {
    throw new AccountError("Tu cuenta ya tiene contraseña. Entra con ella o pídenos por WhatsApp un link para cambiarla.");
  }
  if (!card.customer.phone) throw new AccountError("Tu tarjeta no tiene teléfono. Escríbenos por WhatsApp para crear tu cuenta.");
  const password = checkPassword(input.password, card.customer.phone);
  // Sin carrera: solo si sigue sin contraseña.
  const hash = await hashSecret(password);
  const updated = await prisma.customer.updateMany({
    where: { id: card.customerId, passwordHash: null },
    data: { passwordHash: hash, passwordSetAt: new Date(), sessionVersion: { increment: 1 } },
  });
  if (updated.count !== 1) throw new AccountError("Tu cuenta ya tiene contraseña. Entra con ella.");
  const fresh = await prisma.customer.findUniqueOrThrow({ where: { id: card.customerId }, select: { sessionVersion: true } });
  await startCustomerSession(card.customerId, fresh.sessionVersion);
}

// Cambiar la contraseña con sesión (pide la actual).
export async function changePassword(input: { current?: unknown; password?: unknown }) {
  const me = await getSignedInCustomer();
  if (!me) throw new AccountError("Tu sesión terminó. Vuelve a entrar.");
  if (await isLockedOut(LOGIN_SCOPE)) throw new AccountError("Demasiados intentos. Espera unos minutos e intenta de nuevo.");
  const customer = await prisma.customer.findUniqueOrThrow({ where: { id: me.id }, select: { passwordHash: true } });
  if (!(await verifySecret(typeof input.current === "string" ? input.current : "", customer.passwordHash))) {
    await recordFailure(LOGIN_SCOPE);
    throw new AccountError("Tu contraseña actual no coincide.");
  }
  const password = checkPassword(input.password, me.phone);
  await setPasswordAndSignIn(me.id, password);
}

// Caja: link de un solo uso para que el cliente cree o cambie su
// contraseña. Los anteriores sin usar dejan de servir. Regresa el token en
// claro (solo existe aquí; en la base va su hash).
export async function createPasswordLink(customerId: string, createdById: string | null) {
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  await prisma.$transaction([
    prisma.customerPasswordLink.updateMany({ where: { customerId, usedAt: null }, data: { usedAt: now } }),
    prisma.customerPasswordLink.create({
      data: {
        customerId,
        tokenHash: hashLinkToken(token),
        expiresAt: new Date(now.getTime() + PASSWORD_LINK_DAYS * 24 * 60 * 60 * 1000),
        createdById,
      },
    }),
  ]);
  return token;
}

// --- Favoritos ---------------------------------------------------------------

const MAX_FAVORITES = 200;

export async function getFavoriteIds(customerId: string): Promise<string[]> {
  const rows = await prisma.customerFavorite.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: { productId: true },
    take: MAX_FAVORITES,
  });
  return rows.map((r) => r.productId);
}

// Reemplaza la lista (el navegador manda la suya completa). Ids de
// productos que no existen se ignoran.
export async function replaceFavoriteIds(customerId: string, raw: unknown): Promise<string[]> {
  if (!Array.isArray(raw)) throw new AccountError("Lista de favoritos inválida.");
  const ids = [...new Set(raw.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id)))].slice(
    0,
    MAX_FAVORITES
  );
  const existing = await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } });
  const valid = new Set(existing.map((p) => p.id));
  const keep = ids.filter((id) => valid.has(id));
  await prisma.$transaction([
    prisma.customerFavorite.deleteMany({ where: { customerId, productId: { notIn: keep } } }),
    prisma.customerFavorite.createMany({
      data: keep.map((productId) => ({ customerId, productId })),
      skipDuplicates: true,
    }),
  ]);
  return keep;
}
