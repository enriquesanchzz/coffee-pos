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
//   Inventar teléfonos no da cupones. Al cliente ya se le dice "tras tu
//   primera compra": esa regla llega con los cupones en línea.
// - Las mascotas se agregan después del alta, ya con sesión
//   (addCustomerPet, POST /api/cuenta/mascotas).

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

// El formulario ofrece "Entra a tu cuenta" con este error.
export class DuplicatePhoneError extends SignupError {
  constructor() {
    super(DUPLICATE_PHONE_MESSAGE);
  }
}

export const DUPLICATE_PHONE_MESSAGE =
  "Ese teléfono ya tiene tarjeta. Entra a tu cuenta o escríbenos por WhatsApp.";

const SPECIES: PetSpecies[] = ["PERRO", "GATO", "OTRO"];
export const MAX_PETS = 5;
const MAX_PETS_MESSAGE = `Máximo ${MAX_PETS} mascotas. Escríbenos por WhatsApp para agregar otra.`;

// Ventana de una hora: por IP y en total.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 20;
const MAX_TOTAL = 300;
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
    throw new SignupError("Demasiados registros seguidos. Intenta más tarde o escríbenos por WhatsApp.");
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

// Reglas de una mascota: las mismas en el alta y al agregarla después.
function parsePet(p: Partial<Record<keyof WebSignupPet, unknown>> | null | undefined, label: string, nameLabel: string) {
  const name = text(p?.name, nameLabel, 60, true);
  const species = SPECIES.find((s) => s === p?.species);
  if (!species) throw new SignupError(`${label}: elige si es perro, gato u otro.`);
  let allergies: string[];
  try {
    allergies = normalizeAllergenTags((p?.allergies ?? []) as string[], `${label}, alergias`);
  } catch (err) {
    throw new SignupError(err instanceof Error ? err.message : `${label}: revisa las alergias.`);
  }
  return { name, species, birthDate: birthDate(p?.birthDate, `La fecha de cumpleaños de ${name}`, "1990-01-01"), allergies };
}

function petData(customerId: string, pet: ReturnType<typeof parsePet>, now: Date) {
  return { ...pet, customerId, birthDateSetAt: pet.birthDate ? now : null };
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
  if (rawPets.length > MAX_PETS) throw new SignupError(MAX_PETS_MESSAGE);
  const pets = rawPets.map((p, i) => parsePet(p, `Mascota ${i + 1}`, `El nombre de la mascota ${i + 1}`));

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
  if (!branch?.webSignupEnabled) throw new SignupError("El registro en línea no está disponible. Escríbenos por WhatsApp.");

  // Bot (llenó el campo trampa): no se crea nada.
  if (typeof input.website === "string" && input.website.trim()) {
    throw new SignupError("No se pudo completar el registro. Escríbenos por WhatsApp.");
  }

  // Un error de captura no gasta cupo; cada intento válido sí (también los
  // de teléfono repetido, para que no sirva para averiguar quién es cliente).
  const data = parse(input);
  await takeSlot();

  if (await prisma.customer.findUnique({ where: { phone: data.phone }, select: { id: true } })) {
    throw new DuplicatePhoneError();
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
            // Se activa con su primera compra (lib/welcome-coupon-activation.ts).
            isActive: false,
            awaitsFirstSale: true,
          },
        });
      }

      for (const pet of data.pets) {
        await tx.pet.create({ data: petData(customer.id, pet, now) });
      }
      return { cardCode: card.code!, customerId: customer.id, sessionVersion: customer.sessionVersion };
    });
  } catch (err) {
    // Dos registros simultáneos con el mismo teléfono: gana uno.
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      throw new DuplicatePhoneError();
    }
    throw err;
  }
}

// Mascota agregada después del alta. customerId sale de la sesión, nunca de
// lo que manda el navegador (app/api/cuenta/mascotas).
export async function addCustomerPet(customerId: string, input: Record<string, unknown>): Promise<{ name: string }> {
  const pet = parsePet(
    { name: input.name, species: input.species, birthDate: input.birthDate },
    "Tu mascota",
    "El nombre de tu mascota"
  );
  return prisma.$transaction(async (tx) => {
    // Con el cliente bloqueado, dos envíos a la vez no pasan del máximo.
    await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId} FOR UPDATE`;
    if ((await tx.pet.count({ where: { customerId } })) >= MAX_PETS) throw new SignupError(MAX_PETS_MESSAGE);
    return tx.pet.create({ data: petData(customerId, pet, new Date()), select: { name: true } });
  });
}
