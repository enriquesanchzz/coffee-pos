import "server-only";
import { headers } from "next/headers";
import type { PetSpecies } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { normalizePhoneMx } from "./validation";
import { normalizeAllergenTags } from "./allergens";
import { zonedDateKey } from "./time";
import { generateWelcomeCouponCode } from "./welcome-coupon";
import { hashSecret } from "./password";
import { passwordProblem } from "./customer-account-rules";

// Registro en línea (patadeperro.club/registro, POST /api/registro). Lo usa
// cualquiera desde internet, sin sesión, así que:
// - Límite de registros por IP y global (memoria del proceso, como
//   lib/rate-limit.ts) contra bots y llenado masivo.
// - Teléfono repetido: un aviso genérico, sin decir de quién es.
// - El cupón de bienvenida se crea INACTIVO: se activa cuando quien atiende
//   confirma el teléfono en caja (confirmWebCustomer, actions/customers.ts).
//   Inventar teléfonos no da cupones.

export type WebSignupPet = {
  name: string;
  species: PetSpecies;
  birthDate?: string | null;
  allergies?: string[];
};

export type WebSignupInput = {
  name: string;
  phone: string;
  // Contraseña de la cuenta de la tienda (lib/customer-account.ts).
  password: string;
  birthDate?: string | null;
  whatsappOptIn: boolean;
  privacyAccepted: boolean;
  pets?: WebSignupPet[];
  // Campo trampa: invisible para personas; un bot que llena todo lo llena.
  website?: string;
};

export class SignupError extends Error {}

export const DUPLICATE_PHONE_MESSAGE =
  "Ese teléfono ya tiene tarjeta. Pídela en caja y te la reenviamos por WhatsApp.";

const SPECIES: PetSpecies[] = ["PERRO", "GATO", "OTRO"];
const MAX_PETS = 5;

// Ventana de una hora: por IP y en total.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_TOTAL = 60;
const perIp = new Map<string, number[]>();
let total: number[] = [];

function recent(list: number[], now: number) {
  return list.filter((t) => now - t < WINDOW_MS);
}

async function takeSlot() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const mine = recent(perIp.get(ip) ?? [], now);
  total = recent(total, now);
  if (mine.length >= MAX_PER_IP || total.length >= MAX_TOTAL) {
    throw new SignupError("Demasiados registros seguidos. Intenta más tarde o regístrate en caja.");
  }
  mine.push(now);
  total.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
}

function text(value: unknown, label: string, max: number, required: boolean) {
  const v = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (required && !v) throw new SignupError(`${label} es obligatorio.`);
  if (v.length > max) throw new SignupError(`${label}: máximo ${max} caracteres.`);
  return v;
}

function birthDate(value: unknown, label: string, earliest: string): Date | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new SignupError(`${label} no es válida.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new SignupError(`${label} no es válida.`);
  }
  if (value > zonedDateKey(new Date())) throw new SignupError(`${label} no puede ser futura.`);
  if (value < earliest) throw new SignupError(`Revisa el año de ${label.toLowerCase()}.`);
  return date;
}

function parse(input: WebSignupInput) {
  const name = text(input.name, "Tu nombre", 80, true);
  if (name.length < 2) throw new SignupError("Escribe tu nombre.");
  let phone: string | null;
  try {
    phone = normalizePhoneMx(typeof input.phone === "string" ? input.phone : "", "Tu teléfono");
  } catch (err) {
    throw new SignupError(err instanceof Error ? err.message : "Revisa tu teléfono.");
  }
  if (!phone) throw new SignupError("Tu teléfono es obligatorio.");
  const password = typeof input.password === "string" ? input.password : "";
  const problem = passwordProblem(password, phone);
  if (problem) throw new SignupError(password ? problem : "Crea una contraseña para tu cuenta.");
  if (input.privacyAccepted !== true) throw new SignupError("Para registrarte, acepta el aviso de privacidad.");

  const rawPets = Array.isArray(input.pets) ? input.pets : [];
  if (rawPets.length > MAX_PETS) throw new SignupError(`Máximo ${MAX_PETS} mascotas; las demás agrégalas en caja.`);
  const pets = rawPets.map((p, i) => {
    const label = `Mascota ${i + 1}`;
    const petName = text(p?.name, `El nombre de la mascota ${i + 1}`, 60, true);
    if (!SPECIES.includes(p?.species)) throw new SignupError(`${label}: elige si es perro, gato u otro.`);
    let allergies: string[];
    try {
      allergies = normalizeAllergenTags(p?.allergies ?? [], `${label}, alergias`);
    } catch (err) {
      throw new SignupError(err instanceof Error ? err.message : `${label}: revisa las alergias.`);
    }
    return {
      name: petName,
      species: p.species,
      birthDate: birthDate(p?.birthDate, `La fecha de cumpleaños de ${petName}`, "1990-01-01"),
      allergies,
    };
  });

  return {
    name,
    phone,
    password,
    birthDate: birthDate(input.birthDate, "Tu fecha de cumpleaños", "1900-01-01"),
    whatsappOptIn: input.whatsappOptIn === true,
    pets,
  };
}

// Regresa el código de la tarjeta para mandar al cliente a /lealtad/<código>
// y lo necesario para dejar abierta su sesión de la tienda.
export async function registerWebCustomer(
  input: WebSignupInput
): Promise<{ cardCode: string; customerId: string; sessionVersion: number }> {
  const branch = await prisma.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { webSignupEnabled: true, welcomeCouponPercent: true, welcomeCouponValidDays: true },
  });
  if (!branch?.webSignupEnabled) throw new SignupError("El registro en línea no está disponible. Regístrate en caja.");

  // Bot (llenó el campo trampa): no se crea nada.
  if (typeof input.website === "string" && input.website.trim()) {
    throw new SignupError("No se pudo completar el registro. Regístrate en caja.");
  }

  // Un error de captura no gasta cupo; cada intento válido sí (también los
  // de teléfono repetido, para que no sirva para averiguar quién es cliente).
  const data = parse(input);
  await takeSlot();

  if (await prisma.customer.findUnique({ where: { phone: data.phone }, select: { id: true } })) {
    throw new SignupError(DUPLICATE_PHONE_MESSAGE);
  }

  const now = new Date();
  const passwordHash = await hashSecret(data.password);
  try {
    return await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          name: data.name,
          phone: data.phone,
          birthDate: data.birthDate,
          birthDateSetAt: data.birthDate ? now : null,
          source: "WEB",
          whatsappOptInAt: data.whatsappOptIn ? now : null,
          privacyAcceptedAt: now,
          passwordHash,
          passwordSetAt: now,
        },
      });
      const card = await tx.loyaltyCard.create({ data: { customerId: customer.id, stamps: 0 } });

      if (branch.welcomeCouponPercent > 0) {
        await tx.discountCode.create({
          data: {
            code: generateWelcomeCouponCode(),
            type: "PORCENTAJE",
            value: branch.welcomeCouponPercent,
            customerId: customer.id,
            // Se activa al confirmar en caja (y su vigencia corre desde ahí).
            isActive: false,
          },
        });
      }

      for (const pet of data.pets) {
        await tx.pet.create({
          data: {
            customerId: customer.id,
            name: pet.name,
            species: pet.species,
            birthDate: pet.birthDate,
            birthDateSetAt: pet.birthDate ? now : null,
            allergies: pet.allergies,
          },
        });
      }
      return { cardCode: card.code!, customerId: customer.id, sessionVersion: customer.sessionVersion };
    });
  } catch (err) {
    // Dos registros simultáneos con el mismo teléfono: gana uno.
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      throw new SignupError(DUPLICATE_PHONE_MESSAGE);
    }
    throw err;
  }
}
