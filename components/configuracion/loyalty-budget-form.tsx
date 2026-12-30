"use client";

import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resetSettingsSection as resetSettingsSectionAction,
  updateLoyaltyBudget as updateLoyaltyBudgetAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import type { BusinessSettings } from "@/lib/settings-shared";
import { budgetTotal } from "@/lib/loyalty-budget-shared";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateLoyaltyBudget = withActionErrors(updateLoyaltyBudgetAction);
const resetSettingsSection = withActionErrors(resetSettingsSectionAction);

// Vacío no es 0: NaN para que el servidor lo rechace.
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

const FIELDS = [
  { key: "pointsPercent", id: "budget-points", label: "Puntos generados (%)" },
  { key: "welcomePercent", id: "budget-welcome", label: "Bienvenida (%)" },
  { key: "rewardsPercent", id: "budget-rewards", label: "Cumpleaños y niveles (%)" },
] as const;

// Presupuesto de recompensas: % de las ventas que se espera destinar a cada
// tipo. Solo indicador de Reportes → Lealtad.
export function LoyaltyBudgetForm({ initial }: { initial: BusinessSettings }) {
  const [points, setPoints] = useSyncedState(String(initial.loyaltyBudget.pointsPercent));
  const [welcome, setWelcome] = useSyncedState(String(initial.loyaltyBudget.welcomePercent));
  const [rewards, setRewards] = useSyncedState(String(initial.loyaltyBudget.rewardsPercent));
  const values = { pointsPercent: points, welcomePercent: welcome, rewardsPercent: rewards };
  const setters = { pointsPercent: setPoints, welcomePercent: setWelcome, rewardsPercent: setRewards };
  const total = budgetTotal({
    pointsPercent: Number(points) || 0,
    welcomePercent: Number(welcome) || 0,
    rewardsPercent: Number(rewards) || 0,
  });

  return (
    <SettingsCard
      title="Presupuesto de recompensas"
      description="Qué parte de las ventas se espera destinar a recompensas. Es un indicador para el reporte: no quita ni bloquea recompensas ya generadas."
      onSave={() =>
        updateLoyaltyBudget({ pointsPercent: num(points), welcomePercent: num(welcome), rewardsPercent: num(rewards) })
      }
      onReset={() => resetSettingsSection("presupuesto")}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <div key={f.key} className="flex flex-col gap-1">
            <Label htmlFor={f.id}>{f.label}</Label>
            <Input
              id={f.id}
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={values[f.key]}
              onChange={(e) => setters[f.key](e.target.value)}
            />
          </div>
        ))}
      </div>
      <p className="text-sm" data-testid="presupuesto-total">
        Total: <span className="font-semibold">{total.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%</span> de las ventas.{" "}
        <Link href="/reportes?view=lealtad" className="text-muted-foreground underline">
          Ver el reporte de lealtad
        </Link>
      </p>
    </SettingsCard>
  );
}
