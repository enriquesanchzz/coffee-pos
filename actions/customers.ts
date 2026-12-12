"use server";

import { safeAction } from "@/lib/safe-action";
import { revalidatePath } from "next/cache";
import type { CustomerGender } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { getLoyaltySummary } from "@/lib/loyalty-points";
import type { CustomerLoyaltyChip } from "@/lib/pos-quick";
import { normalizeEmail, normalizePhoneMx } from "@/lib/validation";
import { searchCustomerOptions, CUSTOMER_OPTION_INCLUDE, toCustomerOption, type CustomerOption } from "@/lib/customers";
import { generateWelcomeCouponCode, WELCOME_COUPON_PREFIX } from "@/lib/welcome-coupon";
import { sendLoyaltyCardWhatsApp } from "@/lib/whatsapp-notify";
import type { QueuedWhatsApp } from "@/lib/whatsapp";
import { createPasswordLink, PASSWORD_LINK_DAYS } from "@/lib/customer-account";

// Tarjeta de bienvenida por WhatsApp (si la API está conectada). Nunca hace
// fallar el alta: null = no salió sola y la pantalla ofrece el link manual.
async function sendWelcomeQuietly(customerId: string): Promise<QueuedWhatsApp | null> {
  try {
    return await sendLoyaltyCardWhatsApp(customerId, { welcome: true });
  } catch (err) {
    console.error("[whatsapp] bienvenida", err);
    return null;
  }
}

// Validaciones comunes de alta/edición — el teléfono es @unique en la base;
// sin este chequeo el duplicado solo llegaba como error genérico de Prisma.
async function validateContact(
  input: { phone?: string; email?: string },
  excludeCustomerId?: string
) {
  const email = normalizeEmail(input.email);
  if (email) {
    const sameEmail = await prisma.customer.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        ...(excludeCustomerId ? { id: { not: excludeCustomerId } } : {}),
      },
    });
    if (sameEmail) {
      throw new Error(`Ya existe un cliente con ese email (${sameEmail.name}).`);
    }
  }
  const phone = normalizePhoneMx(input.phone);
  if (phone) {
    const existing = await prisma.customer.findFirst({
      where: { phone, ...(excludeCustomerId ? { id: { not: excludeCustomerId } } : {}) },
    });
    if (existing) {
      throw new Error(`Ya existe un cliente con ese teléfono (${existing.name}).`);
    }
  }
}

export type CreateCustomerInput = {
  employeeId: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string; // para pedidos "A domicilio"
  birthDate?: string; // ISO date, opcional
  gender?: CustomerGender; // opcional — solo para estadísticas, ver lib/customers.ts
  // Aceptó recibir mensajes por WhatsApp (lo pide Meta). Con la API
  // conectada, su tarjeta y cupón le llegan solos.
  whatsappOptIn?: boolean;
};


export const createCustomer = safeAction(async function createCustomer(input: CreateCustomerInput) {
  await assertSessionEmployee(input.employeeId);
  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre del cliente es obligatorio.");
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");
  await validateContact(input);

  const { customer, loyaltyCard, welcomeCoupon } = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        name,
        phone: normalizePhoneMx(input.phone),
        email: normalizeEmail(input.email),
        address: input.address?.trim() || null,
        birthDate: input.birthDate ? new Date(input.birthDate) : null,
        // Ver Customer.birthDateSetAt (cupones de cumpleaños).
        birthDateSetAt: new Date(),
        gender: input.gender ?? null,
        whatsappOptInAt: input.whatsappOptIn ? new Date() : null,
      },
    });

    // Tarjeta de lealtad creada de una vez (no hasta la primera venta,
    // como antes) para que /lealtad/[code] funcione desde el registro —
    // ver lib/loyalty.ts. A clientes viejos sin tarjeta se les crea en su
    // siguiente compra (awardSalePoints, lib/loyalty-points.ts).
    const loyaltyCard = await tx.loyaltyCard.create({
      data: { customerId: customer.id, stamps: 0 },
    });

    // Cupón de bienvenida: % y vigencia de Configuración → Lealtad
    // (10%, sin vencimiento por defecto; 0% = no se crea), personal (solo
    // ese cliente lo puede usar) y de un solo uso — ver
    // actions/discounts.ts (findDiscountCodeByCode) y actions/pos.ts
    // (validateAndConsumeDiscountCode).
    const branch = await tx.branch.findUnique({
      where: { id: DEFAULT_BRANCH_ID },
      select: { welcomeCouponPercent: true, welcomeCouponValidDays: true },
    });
    const couponPercent = branch?.welcomeCouponPercent ?? 10;
    const validDays = branch?.welcomeCouponValidDays ?? null;
    const welcomeCoupon =
      couponPercent > 0
        ? await tx.discountCode.create({
            data: {
              code: generateWelcomeCouponCode(),
              type: "PORCENTAJE",
              value: couponPercent,
              customerId: customer.id,
              expiresAt: validDays ? new Date(Date.now() + validDays * 24 * 60 * 60 * 1000) : null,
            },
          })
        : null;

    return { customer, loyaltyCard, welcomeCoupon };
  });

  revalidatePath("/clientes");

  const whatsapp = input.whatsappOptIn && customer.phone ? await sendWelcomeQuietly(customer.id) : null;

  return {
    id: customer.id,
    loyaltyCardCode: loyaltyCard.code!,
    welcomeCouponCode: welcomeCoupon?.code ?? null,
    whatsapp: whatsapp ? { status: whatsapp.status, error: whatsapp.error } : null,
  };
});

// Actualización parcial: un campo omitido (undefined) se conserva tal cual;
// una cadena vacía (o null en gender) lo borra. Antes reemplazaba el
// registro completo, así que editar desde /clientes/[id] (que no captura
// domicilio) borraba el domicilio guardado desde el POS.
export type UpdateCustomerInput = {
  employeeId: string;
  customerId: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  birthDate?: string;
  gender?: CustomerGender | null;
  // undefined = sin cambio.
  whatsappOptIn?: boolean;
};

function optionalText(value: string | undefined) {
  return value === undefined ? undefined : value.trim() || null;
}

export const updateCustomer = safeAction(async function updateCustomer(input: UpdateCustomerInput) {
  await assertSessionEmployee(input.employeeId);
  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre del cliente es obligatorio.");
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");
  await validateContact(input, input.customerId);

  // Ver Customer.birthDateSetAt: cambiar la fecha la "reinicia" para los
  // cupones de cumpleaños.
  const birthDate =
    input.birthDate === undefined ? undefined : input.birthDate ? new Date(input.birthDate) : null;
  let birthDateSetAt: Date | null | undefined;
  if (birthDate !== undefined) {
    const current = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { birthDate: true } });
    if ((current?.birthDate?.getTime() ?? null) !== (birthDate?.getTime() ?? null)) {
      // También al borrarla: null queda solo para fechas anteriores a la
      // migración (de confianza).
      birthDateSetAt = new Date();
    }
  }

  let whatsappOptInAt: Date | null | undefined;
  if (input.whatsappOptIn !== undefined) {
    const current = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { whatsappOptInAt: true } });
    // Se conserva la fecha original del consentimiento.
    whatsappOptInAt = input.whatsappOptIn ? (current?.whatsappOptInAt ?? new Date()) : null;
  }

  await prisma.customer.update({
    where: { id: input.customerId },
    data: {
      whatsappOptInAt,
      name,
      phone: input.phone === undefined ? undefined : normalizePhoneMx(input.phone),
      email: input.email === undefined ? undefined : normalizeEmail(input.email),
      address: optionalText(input.address),
      birthDate,
      birthDateSetAt,
      gender: input.gender,
    },
  });

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${input.customerId}`);
});

// Buscador de clientes del POS (ver searchCustomerOptions): el navegador ya
// no recibe toda la base, solo lo que coincide con lo que se teclea.
export const searchCustomers = safeAction(async function searchCustomers(input: { employeeId: string; query: string }) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
  return searchCustomerOptions(String(input.query ?? "").slice(0, 80));
});

// Chip del cliente en el POS: puntos y nivel por programa y cuántos cupones
// vigentes tiene (los mismos que ofrece el cobro, listCustomerCoupons).
export const getCustomerLoyaltyChip = safeAction(async function getCustomerLoyaltyChip(input: {
  employeeId: string;
  customerId: string;
}): Promise<CustomerLoyaltyChip> {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
  const [summary, canUseCoupons] = await Promise.all([
    getLoyaltySummary(prisma, input.customerId),
    hasPermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_APLICAR_CODIGO"),
  ]);
  const coupons = canUseCoupons
    ? await prisma.discountCode.count({
        where: {
          customerId: input.customerId,
          isActive: true,
          OR: [{ usedAt: null }, { isReusable: true }],
          AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
        },
      })
    : 0;
  return {
    programs: summary.map((p) => ({ program: p.program, label: p.label, points: p.points, tier: p.tier?.name ?? null })),
    coupons,
  };
});

// Registro en línea: quien atiende confirma en caja que el teléfono es del
// cliente (se lo pregunta o ve su tarjeta en el celular) y eso activa su
// cupón de bienvenida, con la vigencia de Configuración → Lealtad contada
// desde hoy. Ver lib/public-signup.ts.
export const confirmWebCustomer = safeAction(async function confirmWebCustomer(input: {
  employeeId: string;
  customerId: string;
}): Promise<CustomerOption> {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");

  const customer = await prisma.$transaction(async (tx) => {
    const current = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!current) throw new Error("No se encontró al cliente.");
    if (current.source === "WEB" && !current.webConfirmedAt) {
      const now = new Date();
      await tx.customer.update({ where: { id: current.id }, data: { webConfirmedAt: now } });
      const branch = await tx.branch.findUnique({
        where: { id: DEFAULT_BRANCH_ID },
        select: { welcomeCouponValidDays: true },
      });
      const validDays = branch?.welcomeCouponValidDays ?? null;
      await tx.discountCode.updateMany({
        where: {
          customerId: current.id,
          isActive: false,
          usedAt: null,
          code: { startsWith: WELCOME_COUPON_PREFIX },
        },
        data: {
          isActive: true,
          expiresAt: validDays ? new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000) : null,
        },
      });
    }
    return tx.customer.findUniqueOrThrow({ where: { id: current.id }, include: CUSTOMER_OPTION_INCLUDE });
  });

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${customer.id}`);
  // Registro web con permiso de WhatsApp: su tarjeta y cupón ya activo.
  if (customer.whatsappOptInAt && customer.phone) await sendWelcomeQuietly(customer.id);
  return toCustomerOption(customer);
});

// Link de un solo uso para que el cliente cree o cambie la contraseña de su
// cuenta de la tienda (lib/customer-account.ts). Caja lo manda por WhatsApp.
export const createCustomerPasswordLink = safeAction(async function createCustomerPasswordLink(input: {
  employeeId: string;
  customerId: string;
}): Promise<{ token: string; days: number }> {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");
  const customer = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { phone: true } });
  if (!customer) throw new Error("No se encontró al cliente.");
  if (!customer.phone) throw new Error("Captura un teléfono de 10 dígitos: con él entra a su cuenta.");
  const token = await createPasswordLink(input.customerId, input.employeeId);
  return { token, days: PASSWORD_LINK_DAYS };
});
