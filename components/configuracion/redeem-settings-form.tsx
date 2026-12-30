"use client";

import type { BusinessUnit } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resetSettingsSection as resetSettingsSectionAction,
  updateRedeemSettings as updateRedeemSettingsAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import type { BusinessSettings } from "@/lib/settings-shared";
import { quoteRedemption, type RedeemRule } from "@/lib/loyalty-redeem-shared";
import { formatCurrency } from "@/lib/utils";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateRedeemSettings = withActionErrors(updateRedeemSettingsAction);
const resetSettingsSection = withActionErrors(resetSettingsSectionAction);

type RuleDraft = { enabled: boolean; minPurchase: string; maxPercent: string; maxAmount: string };

function toDraft(rule: RedeemRule): RuleDraft {
  return {
    enabled: rule.enabled,
    minPurchase: String(rule.minPurchase),
    maxPercent: String(rule.maxPercent),
    maxAmount: String(rule.maxAmount),
  };
}

// Vacío no es 0: NaN para que el servidor lo rechace.
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

function toRule(d: RuleDraft): RedeemRule {
  return { enabled: d.enabled, minPurchase: num(d.minPurchase), maxPercent: num(d.maxPercent), maxAmount: num(d.maxAmount) };
}

export function RedeemSettingsForm({ initial }: { initial: BusinessSettings }) {
  const [pointValue, setPointValue] = useSyncedState(String(initial.loyaltyRedeem.pointValue));
  const [validDays, setValidDays] = useSyncedState(String(initial.loyaltyPointsValidDays));
  const [cafe, setCafe] = useSyncedState<RuleDraft>(toDraft(initial.loyaltyRedeem.rules.CAFE));
  const [pet, setPet] = useSyncedState<RuleDraft>(toDraft(initial.loyaltyRedeem.rules.PET_SHOP));

  // Ejemplo en vivo: compra de $1,000 en Pet Shop con $300 en puntos.
  const example = quoteRedemption(
    [{ unit: "PET_SHOP", amount: 1000, discountable: true, earnPercent: 100 }],
    { CAFE: 0, PET_SHOP: 300 },
    { pointValue: Number(pointValue) || 0, rules: { CAFE: toRule(cafe), PET_SHOP: toRule(pet) } }
  )[0];

  return (
    <SettingsCard
      title="Canje de puntos"
      description="Los puntos se usan como descuento en compras futuras. Los topes los revisa el sistema al cobrar; el saldo que no se use se conserva. No se combinan con cupones."
      onSave={() =>
        updateRedeemSettings({
          pointValue: num(pointValue),
          validDays: num(validDays),
          rules: { CAFE: toRule(cafe), PET_SHOP: toRule(pet) },
        })
      }
      onReset={() => resetSettingsSection("canje")}
    >
      <div className="flex max-w-xs flex-col gap-1">
        <Label htmlFor="point-value">Valor de cada punto ($)</Label>
        <Input
          id="point-value"
          type="number"
          inputMode="decimal"
          min={0.01}
          step="0.01"
          value={pointValue}
          onChange={(e) => setPointValue(e.target.value)}
        />
      </div>
      <div className="flex max-w-xs flex-col gap-1">
        <Label htmlFor="points-valid-days">Vida de los puntos (días)</Label>
        <Input
          id="points-valid-days"
          type="number"
          inputMode="numeric"
          min={0}
          step="1"
          value={validDays}
          onChange={(e) => setValidDays(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Cada compra da puntos que vencen a los días indicados; se gastan primero los más viejos. 0 = no vencen.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <RuleFields unit="CAFE" label="Cafetería" draft={cafe} onChange={setCafe} />
        <RuleFields unit="PET_SHOP" label="Pet Shop" draft={pet} onChange={setPet} />
      </div>
      {example && (
        <p className="text-xs text-muted-foreground">
          Ejemplo en Pet Shop: compra de $1,000 con {formatCurrency(300)} en puntos →{" "}
          {example.points > 0
            ? `puede usar ${formatCurrency(example.amount)}; le quedan ${300 - example.points} puntos.`
            : example.reason}
        </p>
      )}
    </SettingsCard>
  );
}

function RuleFields({
  unit,
  label,
  draft,
  onChange,
}: {
  unit: BusinessUnit;
  label: string;
  draft: RuleDraft;
  onChange: (d: RuleDraft) => void;
}) {
  const id = unit === "CAFE" ? "cafe" : "pet";
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={draft.enabled}
          onChange={(e) => onChange({ ...draft, enabled: e.target.checked })}
        />
        Se puede pagar con puntos
      </label>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`redeem-min-${id}`}>Compra mínima para canjear ($)</Label>
        <Input
          id={`redeem-min-${id}`}
          type="number"
          inputMode="decimal"
          min={0}
          value={draft.minPurchase}
          onChange={(e) => onChange({ ...draft, minPurchase: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`redeem-percent-${id}`}>Descuento máximo (% de la compra)</Label>
        <Input
          id={`redeem-percent-${id}`}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={draft.maxPercent}
          onChange={(e) => onChange({ ...draft, maxPercent: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`redeem-max-${id}`}>Descuento máximo por compra ($)</Label>
        <Input
          id={`redeem-max-${id}`}
          type="number"
          inputMode="decimal"
          min={0}
          value={draft.maxAmount}
          onChange={(e) => onChange({ ...draft, maxAmount: e.target.value })}
        />
      </div>
    </fieldset>
  );
}
