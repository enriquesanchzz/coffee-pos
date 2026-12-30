import type { LoyaltyRewardType } from "@prisma/client";

// Recompensa de un nivel tal como la ve la app. "CUPON_MONTO" (cupón de
// importe fijo) no existe en el enum de la base: se guarda como
// CUPON_PORCENTAJE con rewardPercent null y rewardAmount. Así una versión
// anterior de la app lee el nivel sin fallar (un valor de enum que no
// conoce rompería cada venta con cliente) y simplemente no entrega cupón.
export type TierRewardKind = LoyaltyRewardType | "CUPON_MONTO";

type StoredReward = {
  rewardType: LoyaltyRewardType;
  rewardPercent: number | null;
  rewardAmount: { toNumber(): number } | number | null;
};

function toNumber(value: { toNumber(): number } | number | null): number | null {
  if (value === null) return null;
  return typeof value === "number" ? value : value.toNumber();
}

export function tierRewardKind(tier: StoredReward): TierRewardKind {
  const amount = toNumber(tier.rewardAmount);
  if (tier.rewardType === "CUPON_PORCENTAJE" && !tier.rewardPercent && amount && amount > 0) return "CUPON_MONTO";
  return tier.rewardType;
}

export function tierRewardAmount(tier: StoredReward): number | null {
  return tierRewardKind(tier) === "CUPON_MONTO" ? toNumber(tier.rewardAmount) : null;
}

// De lo que eligió el administrador a lo que se guarda.
export function storedTierReward(kind: TierRewardKind): LoyaltyRewardType {
  return kind === "CUPON_MONTO" ? "CUPON_PORCENTAJE" : kind;
}

export function pesos(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}
