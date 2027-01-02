"use server";

import { safeAction } from "@/lib/safe-action";
import { audited } from "@/lib/audit";
// Un código "expira el 31" debe valer todo el 31 en la hora de la sucursal.
import { zonedDateKey, zonedEndOfDay } from "@/lib/time";
import { revalidatePath } from "next/cache";
import type { BusinessUnit, DiscountType, DiscountCodeCategory, Prisma } from "@prisma/client";
import { couponLabel, COUPON_LABEL_INCLUDE, type CouponForLabel } from "@/lib/coupon-label";
import { searchCustomerOptions } from "@/lib/customers";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { hasPermission, requirePermission, requireAdminRole } from "@/lib/permissions";

export type CreateDiscountCodeInput = {
  employeeId: string;
  code: string;
  type: DiscountType;
  value: number;
  expiresAt?: string; // ISO date, opcional
  category?: DiscountCodeCategory | null;
  // Dueño del cupón; obligatorio con la categoría "Cliente específico".
  customerId?: string | null;
};

// Reglas comunes de alta/edición (QA-008): el código se teclea en caja, así
// que solo letras sin acento, números y guiones (3–30); los valores deben
// ser posibles (un 200 % o un descuento de $100,000 no lo son) y la fecha
// de expiración no puede estar ya vencida.
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,29}$/;
const MAX_AMOUNT = 10_000;

// freeProduct: un cupón de "producto gratis" de lealtad se guarda con valor
// 0 (el monto sale del precio del producto), así que ahí 0 es válido.
function normalizeAndValidate(input: { code: string; type: DiscountType; value: number }, freeProduct = false) {
  const code = input.code.trim().toUpperCase().replace(/\s+/g, "");
  if (!code) {
    throw new Error("El código es obligatorio.");
  }
  if (!CODE_PATTERN.test(code)) {
    throw new Error("El código solo puede tener letras sin acento, números y guiones (3 a 30 caracteres).");
  }
  if (!(input.value > 0) && !(freeProduct && input.value === 0)) {
    throw new Error("El valor del descuento debe ser mayor a cero.");
  }
  if (input.type === "PORCENTAJE" && input.value > 100) {
    throw new Error("Un descuento por porcentaje no puede ser mayor a 100 %.");
  }
  if (input.type !== "PORCENTAJE" && input.value > MAX_AMOUNT) {
    throw new Error(`El monto no puede ser mayor a $${MAX_AMOUNT.toLocaleString("es-MX")}. Revisa el valor.`);
  }
  return code;
}

function assertNotPast(expiresAt: string | undefined) {
  if (expiresAt && expiresAt.slice(0, 10) < zonedDateKey(new Date())) {
    throw new Error("La fecha de expiración ya pasó.");
  }
}

async function assertCodeAvailable(code: string, excludeId?: string) {
  const existing = await prisma.discountCode.findFirst({
    where: { code, ...(excludeId ? { id: { not: excludeId } } : {}) },
  });
  if (existing) {
    throw new Error(`Ya existe el código ${code}.`);
  }
}

// "Cliente específico" es un cupón personal: solo lo usa su dueño y una vez
// (lib/discount-rules.ts). Sin dueño lo podría usar cualquiera.
async function ownerFor(category: DiscountCodeCategory | null | undefined, customerId: string | null | undefined) {
  if (category !== "CLIENTE_ESPECIFICO") return null;
  if (!customerId) throw new Error("Elige para qué cliente es el código.");
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!customer) throw new Error("No se encontró ese cliente. Búscalo otra vez.");
  return customer.id;
}

// Para elegir al dueño de un código (Descuentos).
export const searchCodeCustomers = safeAction(async function searchCodeCustomers(input: { employeeId: string; query: string }) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_CODIGO_CREAR");
  const found = await searchCustomerOptions(String(input.query ?? "").slice(0, 80));
  return found.map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
});

function describeCreateDiscountCode(i: CreateDiscountCodeInput) {
  return { summary: `Creó el código ${i.code.trim().toUpperCase()} (${i.type === "PORCENTAJE" ? `${i.value}%` : `$${i.value}`})`, entityType: "DiscountCode" };
}

export const createDiscountCode = safeAction(audited("descuentos.codigo", describeCreateDiscountCode, async function createDiscountCode(input: CreateDiscountCodeInput) {
  await assertSessionEmployee(input.employeeId);
  const code = normalizeAndValidate(input);
  assertNotPast(input.expiresAt);

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_CODIGO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  await assertCodeAvailable(code);
  const customerId = await ownerFor(input.category, input.customerId);

  await prisma.discountCode.create({
    data: {
      code,
      type: input.type,
      value: input.value,
      expiresAt: input.expiresAt ? zonedEndOfDay(input.expiresAt.slice(0, 10)) : null,
      category: input.category ?? null,
      customerId,
    },
  });

  revalidatePath("/descuentos");
}));

export type UpdateDiscountCodeInput = {
  employeeId: string;
  discountCodeId: string;
  code: string;
  type: DiscountType;
  value: number;
  expiresAt?: string; // ISO date, opcional
  category?: DiscountCodeCategory | null;
  // Dueño del cupón; obligatorio con la categoría "Cliente específico".
  customerId?: string | null;
  isActive: boolean;
};

function describeUpdateDiscountCode(i: UpdateDiscountCodeInput) {
  return { summary: `Editó el código ${i.code.trim().toUpperCase()}${i.isActive === false ? " (desactivado)" : ""}`, entityType: "DiscountCode", entityId: i.discountCodeId };
}

export const updateDiscountCode = safeAction(audited("descuentos.codigo", describeUpdateDiscountCode, async function updateDiscountCode(input: UpdateDiscountCodeInput) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_CODIGO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const current = await prisma.discountCode.findUniqueOrThrow({ where: { id: input.discountCodeId } });
  const code = normalizeAndValidate(input, Boolean(current.productVariantId));
  await assertCodeAvailable(code, input.discountCodeId);

  // Una fecha ya vencida solo se rechaza si se está cambiando (desactivar o
  // corregir un código viejo no debe exigir moverle la fecha).
  const currentKey = current.expiresAt ? zonedDateKey(current.expiresAt) : undefined;
  if (input.expiresAt && input.expiresAt.slice(0, 10) !== currentKey) {
    assertNotPast(input.expiresAt);
  }
  // Cupones de lealtad: el descuento permanente lo maneja el nivel del
  // cliente, y un cupón de un negocio o producto conserva su valor (un
  // "Latte gratis" no puede volverse 100% de otra cosa por editarlo).
  if (current.loyaltyProgram) {
    throw new Error("Este descuento lo maneja el nivel del cliente: cámbialo en Clientes → Lealtad.");
  }
  if (
    (current.businessUnit || current.productVariantId) &&
    (input.type !== current.type || !current.value.equals(input.value) || code !== current.code)
  ) {
    throw new Error("Es una recompensa de lealtad: solo se puede cambiar su vencimiento o desactivarla.");
  }

  // Un cupón automático sin categoría conserva su dueño.
  const wasPersonal = current.category === "CLIENTE_ESPECIFICO";
  const customerId =
    input.category === "CLIENTE_ESPECIFICO"
      ? await ownerFor(input.category, input.customerId ?? current.customerId)
      : wasPersonal
        ? null
        : current.customerId;
  if (customerId !== current.customerId && (current.businessUnit || current.productVariantId || current.usedAt)) {
    throw new Error(
      current.usedAt ? "Ese código ya se usó: crea uno nuevo para otro cliente." : "Es una recompensa de lealtad: no se puede pasar a otro cliente."
    );
  }

  await prisma.discountCode.update({
    where: { id: input.discountCodeId },
    data: {
      code,
      type: input.type,
      value: input.value,
      expiresAt: input.expiresAt ? zonedEndOfDay(input.expiresAt.slice(0, 10)) : null,
      category: input.category ?? null,
      customerId,
      isActive: input.isActive,
      // Activado a mano: ya no espera la confirmación del cliente.
      ...(input.isActive ? { awaitsFirstSale: false } : {}),
    },
  });

  revalidatePath("/descuentos");
}));

export type FindDiscountCodeByCodeInput = {
  employeeId: string;
  code: string;
  // Cliente seleccionado en la venta actual — obligatorio para validar
  // un código personal (ver DiscountCode.customerId). Un código
  // genérico (customerId null) no lo necesita.
  customerId?: string;
};

export type FoundDiscountCode = {
  id: string;
  code: string;
  type: DiscountType;
  value: number;
  // Cupones con alcance: el monto real lo calcula el servidor
  // (previewDiscountCode en actions/pos.ts), no el navegador.
  scoped: boolean;
  // A qué se le descuenta (base de la propina, lib/tips.ts).
  scope: { businessUnit: BusinessUnit | null; productVariantId: string | null };
  // Texto para el cajero, ej. "10% en Cafetería", "Latte (Chico) gratis".
  label: string;
};

type CodeForLabel = CouponForLabel & {
  id: string;
  code: string;
  value: Prisma.Decimal;
  productVariantId: string | null;
};

function toFoundCode(code: CodeForLabel): FoundDiscountCode {
  return {
    id: code.id,
    code: code.code,
    type: code.type,
    value: code.value.toNumber(),
    scoped: code.businessUnit !== null || code.productVariantId !== null || code.minPurchase != null || code.maxDiscount != null,
    scope: { businessUnit: code.businessUnit, productVariantId: code.productVariantId },
    label: couponLabel(code),
  };
}

const CODE_LABEL_INCLUDE = COUPON_LABEL_INCLUDE;

// Cupones personales vigentes de un cliente (bienvenida, recompensas de
// nivel, cumpleaños) — el POS los ofrece al seleccionar al cliente.
export const listCustomerCoupons = safeAction(async function listCustomerCoupons(input: {
  employeeId: string;
  customerId: string;
}): Promise<FoundDiscountCode[]> {
  await assertSessionEmployee(input.employeeId);
  if (!(await hasPermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_APLICAR_CODIGO"))) return [];
  const codes = await prisma.discountCode.findMany({
    where: {
      customerId: input.customerId,
      isActive: true,
      OR: [{ usedAt: null }, { isReusable: true }],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
    },
    include: CODE_LABEL_INCLUDE,
    orderBy: { id: "asc" },
  });
  return codes.map(toFoundCode);
});

// Usado desde el checkout: el cajero teclea el código de texto que le dio
// el cliente, no conoce el id.
export const findDiscountCodeByCode = safeAction(async function findDiscountCodeByCode(
  input: FindDiscountCodeByCodeInput
): Promise<FoundDiscountCode> {
  await assertSessionEmployee(input.employeeId);

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_APLICAR_CODIGO");

  const discountCode = await prisma.discountCode.findUnique({
    where: { code: input.code.trim().toUpperCase() },
    include: CODE_LABEL_INCLUDE,
  });

  if (!discountCode) {
    throw new Error("Ese código de descuento no existe.");
  }
  if (!discountCode.isActive) {
    throw new Error("Ese código de descuento está inactivo.");
  }
  if (discountCode.expiresAt && discountCode.expiresAt < new Date()) {
    throw new Error("Ese código de descuento ya expiró.");
  }
  // Cupón personal (ej. el de bienvenida al registrar cliente, ver
  // actions/customers.ts) — solo lo puede usar ese cliente, y solo una
  // vez.
  if (discountCode.customerId) {
    if (discountCode.customerId !== input.customerId) {
      throw new Error("Este cupón es para otro cliente.");
    }
    if (discountCode.usedAt && !discountCode.isReusable) {
      throw new Error("Este cupón ya se usó.");
    }
  }

  return toFoundCode(discountCode);
});
