import type { BusinessUnit, LoyaltyProgram, LoyaltyRewardType } from "@prisma/client";
import { isProgramVisible, normalizePublicUnits } from "./public-business";
import { prisma } from "./prisma";
import { activePrograms, loadLoyaltyConfig, PROGRAM_LABELS } from "./loyalty-points";
import { earnRuleLabel, earnRuleSentence, pointsFor, type EarnRule } from "./loyalty-earn";
import { pesos, tierRewardAmount, tierRewardKind } from "./loyalty-tier-reward";
import { birthdayCouponText, welcomeCouponValue, type BusinessSettings } from "./settings-shared";

// "Cómo funciona tu tarjeta" para el cliente (registro y tarjeta): sale de
// la configuración real (Configuración → Lealtad), así que no promete nada
// que no esté configurado. Solo datos públicos: reglas, niveles y premios,
// y solo de los negocios que ve el cliente (lib/public-business.ts).

export type LoyaltyInfoTier = {
  name: string;
  points: number;
  reward: string | null;
  rewardType: LoyaltyRewardType;
  // Solo en premios de porcentaje (cupón o descuento permanente).
  rewardPercent: number | null;
  // Solo en cupones de importe fijo.
  rewardAmount: number | null;
};

export type LoyaltyInfo = {
  // Cómo se ganan puntos en cada negocio, con un ejemplo de $200.
  // sentence: la regla en una frase (página de registro); null = no da puntos.
  earn: { business: string; rule: string; sentence: string | null; example: string }[];
  // Un solo saldo para los dos negocios (modo "puntos globales").
  shared: boolean;
  // El cliente ve los dos negocios (si no, no se habla de "cada negocio").
  multiBusiness: boolean;
  // Niveles por programa (uno solo en modo global).
  ladders: { label: string | null; tiers: LoyaltyInfoTier[] }[];
  // Al llegar al último nivel se vuelve a empezar (y se ganan otra vez).
  restartsAtTop: boolean;
  // Cupón de bienvenida ("$20" / "10%") y su compra mínima (0 = sin mínimo).
  welcome: string | null;
  welcomeMinPurchase: number;
  // Cupones de cumpleaños ("5% (hasta $30)"); null = no se regala.
  birthdayCustomer: string | null;
  birthdayPet: string | null;
  birthdayPetPercent: number;
};

const EXAMPLE_AMOUNT = 200;

function exampleText(rule: EarnRule) {
  const points = pointsFor(EXAMPLE_AMOUNT, rule);
  return `Una compra de $${EXAMPLE_AMOUNT} te da ${points} ${points === 1 ? "punto" : "puntos"}.`;
}

function rewardText(
  tier: {
    rewardType: LoyaltyRewardType;
    rewardPercent: number | null;
    rewardAmount: number | null;
    benefits: string | null;
    productName: string | null;
  },
  scope: string
): string | null {
  const custom = tier.benefits?.trim() || null;
  // "$20 de descuento en Pet Shop": la portada pone la cantidad en grande.
  if (tier.rewardAmount) return `${pesos(tier.rewardAmount)} de descuento${scope}`;
  switch (tier.rewardType) {
    case "CUPON_PORCENTAJE":
      return tier.rewardPercent ? `Cupón de ${tier.rewardPercent}% de descuento${scope}` : custom;
    case "PRODUCTO_GRATIS":
      return tier.productName ? `${tier.productName} gratis` : custom;
    case "DESCUENTO_PERMANENTE":
      return tier.rewardPercent ? `${tier.rewardPercent}% de descuento en cada compra${scope}` : custom;
    default:
      return custom;
  }
}

export async function getLoyaltyInfo(
  settings: Pick<
    BusinessSettings,
    | "welcomeCouponPercent"
    | "welcomeCouponAmount"
    | "welcomeCouponMinPurchase"
    | "birthdayCustomerPercent"
    | "birthdayPetPercent"
    | "birthdayCustomerMaxDiscount"
    | "birthdayPetMaxDiscount"
  > & { publicBusinessUnits: readonly BusinessUnit[] }
): Promise<LoyaltyInfo> {
  const visible = normalizePublicUnits(settings.publicBusinessUnits);
  const config = await loadLoyaltyConfig(prisma);
  const programs = activePrograms(config.mode).filter((p) => isProgramVisible(p, visible));
  const tiers = await prisma.loyaltyTier.findMany({
    where: { program: { in: programs } },
    select: {
      program: true,
      name: true,
      pointsRequired: true,
      rewardType: true,
      rewardPercent: true,
      rewardAmount: true,
      benefits: true,
      rewardVariant: { select: { name: true, product: { select: { name: true } } } },
    },
    orderBy: { pointsRequired: "asc" },
  });
  const shared = config.mode === "GLOBAL";
  const scopeOf = (program: LoyaltyProgram) => (shared || visible.length < 2 ? "" : ` en ${PROGRAM_LABELS[program]}`);

  return {
    earn: visible.map((unit) => ({
      business: PROGRAM_LABELS[unit],
      rule: earnRuleLabel(config.earn[unit]),
      sentence: earnRuleSentence(config.earn[unit]),
      example: exampleText(config.earn[unit]),
    })),
    shared,
    multiBusiness: visible.length > 1,
    ladders: programs
      .map((program) => ({
        label: shared || visible.length < 2 ? null : PROGRAM_LABELS[program],
        tiers: tiers
          .filter((t) => t.program === program)
          .map((t) => {
            const variant = t.rewardVariant;
            const productName = variant
              ? variant.name.trim().toLowerCase() === "única" || variant.name === variant.product.name
                ? variant.product.name
                : `${variant.product.name} (${variant.name})`
              : null;
            const rewardAmount = tierRewardAmount(t);
            return {
              name: t.name,
              points: t.pointsRequired,
              reward: rewardText({ ...t, rewardAmount, productName }, scopeOf(program)),
              rewardType: t.rewardType,
              rewardPercent:
                tierRewardKind(t) === "CUPON_PORCENTAJE" || t.rewardType === "DESCUENTO_PERMANENTE" ? t.rewardPercent || null : null,
              rewardAmount,
            };
          }),
      }))
      .filter((l) => l.tiers.length > 0),
    restartsAtTop: config.resetAtTopLevel,
    welcome: welcomeCouponValue(settings),
    welcomeMinPurchase: settings.welcomeCouponAmount > 0 ? settings.welcomeCouponMinPurchase : 0,
    birthdayCustomer:
      settings.birthdayCustomerPercent > 0
        ? birthdayCouponText(settings.birthdayCustomerPercent, settings.birthdayCustomerMaxDiscount)
        : null,
    birthdayPet:
      settings.birthdayPetPercent > 0 ? birthdayCouponText(settings.birthdayPetPercent, settings.birthdayPetMaxDiscount) : null,
    birthdayPetPercent: settings.birthdayPetPercent,
  };
}
