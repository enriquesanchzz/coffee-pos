import type { LoyaltyProgram, LoyaltyRewardType } from "@prisma/client";
import { prisma } from "./prisma";
import { activePrograms, loadLoyaltyConfig, PROGRAM_LABELS } from "./loyalty-points";
import { earnRuleLabel, pointsFor, type EarnRule } from "./loyalty-earn";

// "Cómo funciona tu tarjeta" para el cliente (registro y tarjeta): sale de
// la configuración real (Configuración → Lealtad), así que no promete nada
// que no esté configurado. Solo datos públicos: reglas, niveles y premios.

export type LoyaltyInfo = {
  // Cómo se ganan puntos en cada negocio, con un ejemplo de $200.
  earn: { business: string; rule: string; example: string }[];
  // Un solo saldo para los dos negocios (modo "puntos globales").
  shared: boolean;
  // Niveles por programa (uno solo en modo global).
  ladders: { label: string | null; tiers: { name: string; points: number; reward: string | null }[] }[];
  // Al llegar al último nivel se vuelve a empezar (y se ganan otra vez).
  restartsAtTop: boolean;
  welcomePercent: number;
  birthdayCustomerPercent: number;
  birthdayPetPercent: number;
};

const EXAMPLE_AMOUNT = 200;

function exampleText(rule: EarnRule) {
  const points = pointsFor(EXAMPLE_AMOUNT, rule);
  return `Una compra de $${EXAMPLE_AMOUNT} te da ${points} ${points === 1 ? "punto" : "puntos"}.`;
}

function rewardText(
  tier: { rewardType: LoyaltyRewardType; rewardPercent: number | null; benefits: string | null; productName: string | null },
  scope: string
): string | null {
  const custom = tier.benefits?.trim() || null;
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

export async function getLoyaltyInfo(settings: {
  welcomeCouponPercent: number;
  birthdayCustomerPercent: number;
  birthdayPetPercent: number;
}): Promise<LoyaltyInfo> {
  const config = await loadLoyaltyConfig(prisma);
  const programs = activePrograms(config.mode);
  const tiers = await prisma.loyaltyTier.findMany({
    where: { program: { in: programs } },
    select: {
      program: true,
      name: true,
      pointsRequired: true,
      rewardType: true,
      rewardPercent: true,
      benefits: true,
      rewardVariant: { select: { name: true, product: { select: { name: true } } } },
    },
    orderBy: { pointsRequired: "asc" },
  });
  const shared = config.mode === "GLOBAL";
  const scopeOf = (program: LoyaltyProgram) => (shared ? "" : ` en ${PROGRAM_LABELS[program]}`);

  return {
    earn: [
      { business: "Cafetería", rule: earnRuleLabel(config.earn.CAFE), example: exampleText(config.earn.CAFE) },
      { business: "Pet Shop", rule: earnRuleLabel(config.earn.PET_SHOP), example: exampleText(config.earn.PET_SHOP) },
    ],
    shared,
    ladders: programs
      .map((program) => ({
        label: shared ? null : PROGRAM_LABELS[program],
        tiers: tiers
          .filter((t) => t.program === program)
          .map((t) => {
            const variant = t.rewardVariant;
            const productName = variant
              ? variant.name.trim().toLowerCase() === "única" || variant.name === variant.product.name
                ? variant.product.name
                : `${variant.product.name} (${variant.name})`
              : null;
            return {
              name: t.name,
              points: t.pointsRequired,
              reward: rewardText({ ...t, productName }, scopeOf(program)),
            };
          }),
      }))
      .filter((l) => l.tiers.length > 0),
    restartsAtTop: config.resetAtTopLevel,
    welcomePercent: settings.welcomeCouponPercent,
    birthdayCustomerPercent: settings.birthdayCustomerPercent,
    birthdayPetPercent: settings.birthdayPetPercent,
  };
}
