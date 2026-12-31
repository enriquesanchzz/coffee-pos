import type { LoyaltyInfo, LoyaltyInfoTier } from "@/lib/loyalty-info";
import { cn } from "@/lib/utils";

// Premios del programa (Configuración → Lealtad). Los usan el registro y la
// tarjeta: así las dos páginas anuncian siempre lo mismo.

export type RewardLadder = LoyaltyInfo["ladders"][number];

export function rewardLadders(info: LoyaltyInfo): RewardLadder[] {
  return info.ladders.map((l) => ({ ...l, tiers: l.tiers.filter((t) => t.reward) })).filter((l) => l.tiers.length > 0);
}

// "77%", "$20" o null (premio escrito a mano o producto gratis).
export function rewardAmount(tier: LoyaltyInfoTier): string | null {
  return tier.rewardPercent ? `${tier.rewardPercent}%` : (splitAmount(tier.reward)?.[1] ?? null);
}

// "$200 de regalo": la cantidad en grande y el resto debajo.
function splitAmount(reward: string | null) {
  return /^(\$\d[\d,.]*)\s+(.+)$/.exec(reward ?? "");
}

// Cómo se ganan los puntos. Solo se nombra el negocio si las reglas cambian
// de uno a otro.
export function EarnSentences({ info, className }: { info: LoyaltyInfo; className?: string }) {
  const earn = info.earn.filter((e) => e.sentence);
  const sameRule = new Set(info.earn.map((e) => e.sentence)).size === 1;
  return (sameRule ? earn.slice(0, 1) : earn).map((e) => (
    <p key={e.business} className={className}>
      {!sameRule && <span className="font-semibold">{e.business}: </span>}
      {e.sentence}
    </p>
  ));
}

export function RewardGrids({ ladders, compact = false }: { ladders: RewardLadder[]; compact?: boolean }) {
  return ladders.map((ladder) => (
    <div key={ladder.label ?? "global"} className="flex flex-col gap-3">
      {ladder.label && <h3 className="text-xl font-semibold">{ladder.label}</h3>}
      <ul className={cn("grid", compact ? "grid-cols-2 gap-2.5" : "grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3")}>
        {ladder.tiers.map((t, i) => (
          <Reward key={t.name} tier={t} fromEnd={ladder.tiers.length - 1 - i} index={i} compact={compact} />
        ))}
      </ul>
    </div>
  ));
}

// El premio mayor va en verde, el anterior en miel y los demás alternan tintes.
function Reward({ tier, index, fromEnd, compact }: { tier: LoyaltyInfoTier; index: number; fromEnd: number; compact: boolean }) {
  const color =
    fromEnd === 0
      ? "bg-pdp-ink text-pdp-cream"
      : fromEnd === 1
        ? "bg-pdp-honey"
        : index % 2 === 0
          ? "bg-pdp-tint-2"
          : "bg-pdp-tint-3";
  const big = rewardAmount(tier);
  const small = tier.rewardPercent
    ? tier.rewardType === "DESCUENTO_PERMANENTE"
      ? "de descuento en cada compra"
      : "de descuento"
    : splitAmount(tier.reward)?.[2];
  return (
    <li className={cn("flex min-w-0 flex-col gap-0.5", compact ? "rounded-[22px] px-[18px] py-4" : "rounded-pdp-card px-[18px] pb-4 pt-[18px]", color)}>
      {big ? (
        <>
          <span className={cn("font-bold", compact ? "text-[38px] leading-10 tracking-[-1px]" : "text-[54px] leading-[56px] tracking-[-2px]")}>{big}</span>
          <span className={compact ? "text-base font-medium leading-5" : "text-lg font-semibold leading-[23px]"}>{small}</span>
        </>
      ) : (
        <span className={cn("break-words font-bold", compact ? "text-xl leading-6" : "text-2xl leading-7")}>{tier.reward}</span>
      )}
      <span className={cn("mt-auto text-base leading-[21px]", compact ? "pt-1.5" : "pt-3.5")}>
        Con {tier.points} {tier.points === 1 ? "punto" : "puntos"}
      </span>
    </li>
  );
}
