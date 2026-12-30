"use client";

import type { LoyaltyEarnMethod, LoyaltyMode } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resetSettingsSection as resetSettingsSectionAction,
  updateLoyaltySettings as updateLoyaltySettingsAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import type { BusinessSettings } from "@/lib/settings-shared";
import { cn } from "@/lib/utils";
import { EARN_LIMITS, pointsFor } from "@/lib/loyalty-earn";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateLoyaltySettings = withActionErrors(updateLoyaltySettingsAction);
const resetSettingsSection = withActionErrors(resetSettingsSectionAction);

const MODES: { value: LoyaltyMode; label: string; description: string }[] = [
  {
    value: "SEPARADO",
    label: "Tarjetas separadas",
    description: "Cafetería y Pet Shop llevan su propio saldo y sus propios niveles, con el mismo QR del cliente.",
  },
  {
    value: "GLOBAL",
    label: "Puntos globales",
    description: "Todas las compras suman a un solo saldo y una sola escalera de niveles.",
  },
];

export function LoyaltySettingsForm({ initial }: { initial: BusinessSettings }) {
  const [mode, setMode] = useSyncedState<LoyaltyMode>(initial.loyaltyMode);
  const [cafeMethod, setCafeMethod] = useSyncedState<LoyaltyEarnMethod>(initial.loyaltyEarnMethodCafe);
  const [cafeValue, setCafeValue] = useSyncedState(String(initial.loyaltyEarnValueCafe));
  const [petMethod, setPetMethod] = useSyncedState<LoyaltyEarnMethod>(initial.loyaltyEarnMethodPetShop);
  const [petValue, setPetValue] = useSyncedState(String(initial.loyaltyEarnValuePetShop));
  const [resetAtTop, setResetAtTop] = useSyncedState(initial.loyaltyResetAtTopLevel);
  const [couponPercent, setCouponPercent] = useSyncedState(String(initial.welcomeCouponPercent));
  const [couponAmount, setCouponAmount] = useSyncedState(String(initial.welcomeCouponAmount));
  const [couponMin, setCouponMin] = useSyncedState(String(initial.welcomeCouponMinPurchase));
  // En pesos (programa actual) o en % (como antes). En pesos manda sobre el %.
  const [couponKind, setCouponKind] = useSyncedState<"MONTO" | "PORCENTAJE">(
    initial.welcomeCouponAmount > 0 || initial.welcomeCouponPercent === 0 ? "MONTO" : "PORCENTAJE"
  );
  const [validDays, setValidDays] = useSyncedState(initial.welcomeCouponValidDays ? String(initial.welcomeCouponValidDays) : "");

  // Ejemplo en vivo, para que el admin vea qué significa cada regla.
  const exampleCafe = pointsFor(200, { method: cafeMethod, value: Number(cafeValue) || 0 });
  const examplePet = pointsFor(300, { method: petMethod, value: Number(petValue) || 0 });

  return (
    <SettingsCard
      title="Puntos y cupón de bienvenida"
      description="Cada compra con cliente suma puntos según lo cobrado (después de descuentos, sin propina). Los cambios aplican a las compras siguientes."
      onSave={() =>
        updateLoyaltySettings({
          loyaltyMode: mode,
          // Vacío no es 0: se manda NaN para que el servidor lo rechace.
          loyaltyEarnMethodCafe: cafeMethod,
          loyaltyEarnValueCafe: cafeValue.trim() === "" ? NaN : Number(cafeValue),
          loyaltyEarnMethodPetShop: petMethod,
          loyaltyEarnValuePetShop: petValue.trim() === "" ? NaN : Number(petValue),
          loyaltyResetAtTopLevel: resetAtTop,
          // El tipo que no se usa se manda en 0 (en pesos manda sobre el %).
          welcomeCouponPercent: couponKind === "PORCENTAJE" ? numberOrNaN(couponPercent) : 0,
          welcomeCouponAmount: couponKind === "MONTO" ? numberOrNaN(couponAmount) : 0,
          welcomeCouponMinPurchase: couponKind === "MONTO" ? (couponMin.trim() === "" ? 0 : numberOrNaN(couponMin)) : 0,
          welcomeCouponValidDays: validDays.trim() === "" ? null : Number(validDays),
        })
      }
      onReset={() => resetSettingsSection("lealtad")}
    >
      <div className="flex flex-col gap-1">
        <Label id="loyalty-mode">Cómo se acumulan</Label>
        <div role="radiogroup" aria-labelledby="loyalty-mode" className="grid gap-2 sm:grid-cols-2">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              onClick={() => setMode(m.value)}
              className={cn(
                "flex min-h-11 flex-col items-start rounded-md border px-3 py-2 text-left text-sm",
                mode === m.value ? "border-primary bg-primary/10" : "border-input hover:bg-muted"
              )}
            >
              <span className="font-medium">{m.label}</span>
              <span className="text-xs text-muted-foreground">{m.description}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <EarnRuleField id="cafe" label="Cafetería" method={cafeMethod} onMethod={setCafeMethod} value={cafeValue} onValue={setCafeValue} />
        <EarnRuleField id="pet" label="Pet Shop" method={petMethod} onMethod={setPetMethod} value={petValue} onValue={setPetValue} />
      </div>
      <p className="text-xs text-muted-foreground">
        Ejemplo: $200 en Cafetería + $300 en Pet Shop ={" "}
        {mode === "SEPARADO"
          ? `${exampleCafe} puntos de Cafetería y ${examplePet} de Pet Shop.`
          : `${exampleCafe + examplePet} puntos.`}{" "}
        Se redondea hacia abajo.
      </p>

      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4"
          checked={resetAtTop}
          onChange={(e) => setResetAtTop(e.target.checked)}
        />
        <span>
          <span className="font-medium">Reiniciar al llegar al último nivel</span>
          <span className="block text-xs text-muted-foreground">
            Activado: al alcanzar el nivel más alto los puntos vuelven a 0 (se conserva el excedente) y las recompensas se
            pueden volver a ganar; los niveles y descuentos permanentes empiezan de nuevo. Quien ya pase del tope se
            reinicia en su siguiente compra, sin repetir premios. Desactivado: los puntos se acumulan siempre y el nivel es un estatus.
          </span>
        </span>
      </label>

      <div className="flex flex-col gap-1">
        <Label id="welcome-kind">Cupón de bienvenida</Label>
        <div role="radiogroup" aria-labelledby="welcome-kind" className="grid gap-2 sm:grid-cols-2">
          {WELCOME_KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              role="radio"
              aria-checked={couponKind === k.value}
              onClick={() => setCouponKind(k.value)}
              className={cn(
                "flex min-h-11 items-center rounded-md border px-3 py-2 text-left text-sm",
                couponKind === k.value ? "border-primary bg-primary/10" : "border-input hover:bg-muted"
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Uno por cliente. Se activa al darlo de alta en caja, o al confirmar en caja el teléfono de quien se registró en línea; la vigencia cuenta desde ahí. No se combina con otro cupón ni con puntos.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {couponKind === "MONTO" ? (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="welcome-amount">Cupón de bienvenida ($)</Label>
              <Input
                id="welcome-amount"
                type="number"
                min="0"
                step="1"
                value={couponAmount}
                onChange={(e) => setCouponAmount(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">0 = no se regala cupón.</p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="welcome-min">Compra mínima para usarlo ($)</Label>
              <Input
                id="welcome-min"
                type="number"
                min="0"
                step="1"
                placeholder="Sin mínimo"
                value={couponMin}
                onChange={(e) => setCouponMin(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">Vacío o 0 = sin mínimo.</p>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1">
            <Label htmlFor="welcome-percent">Cupón de bienvenida (%)</Label>
            <Input
              id="welcome-percent"
              type="number"
              min="0"
              max="100"
              step="1"
              value={couponPercent}
              onChange={(e) => setCouponPercent(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">0 = no se regala cupón.</p>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="welcome-days">Vigencia del cupón (días)</Label>
          <Input
            id="welcome-days"
            type="number"
            min="1"
            step="1"
            placeholder="No vence"
            value={validDays}
            onChange={(e) => setValidDays(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Desde que se activa. Vacío = no vence.</p>
        </div>
      </div>
    </SettingsCard>
  );
}

const WELCOME_KINDS: { value: "MONTO" | "PORCENTAJE"; label: string }[] = [
  { value: "MONTO", label: "En pesos, con compra mínima" },
  { value: "PORCENTAJE", label: "Porcentaje de descuento" },
];

// Vacío no es 0: NaN para que el servidor lo rechace.
function numberOrNaN(value: string) {
  return value.trim() === "" ? NaN : Number(value);
}

const EARN_METHODS: { value: LoyaltyEarnMethod; label: string }[] = [
  { value: "POR_MONTO", label: "1 punto por cada $X gastados" },
  { value: "PORCENTAJE", label: "El X% de la compra en puntos" },
];

// Regla de un negocio: método (radio) y su cantidad ($ o %).
function EarnRuleField({
  id,
  label,
  method,
  onMethod,
  value,
  onValue,
}: {
  id: string;
  label: string;
  method: LoyaltyEarnMethod;
  onMethod: (m: LoyaltyEarnMethod) => void;
  value: string;
  onValue: (v: string) => void;
}) {
  const limits = EARN_LIMITS[method];
  const inputId = `earn-${id}`;
  const byAmount = method === "POR_MONTO";
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">Puntos en {label}</legend>
      <div role="radiogroup" aria-label={`Cómo gana puntos ${label}`} className="flex flex-col gap-1.5">
        {EARN_METHODS.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={method === m.value}
            onClick={() => onMethod(m.value)}
            className={cn(
              "flex min-h-11 items-center rounded-md border px-3 text-left text-sm",
              method === m.value ? "border-primary bg-primary/10 font-medium" : "border-input hover:bg-muted"
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={inputId}>{byAmount ? `Pesos por punto en ${label} ($X)` : `Porcentaje en puntos en ${label} (X%)`}</Label>
        <div className="relative">
          <span
            className={cn(
              "pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm text-muted-foreground",
              byAmount ? "left-3" : "right-3"
            )}
            aria-hidden="true"
          >
            {byAmount ? "$" : "%"}
          </span>
          <Input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={limits.min}
            max={limits.max}
            step="0.01"
            value={value}
            onChange={(e) => onValue(e.target.value)}
            className={byAmount ? "pl-7" : "pr-8"}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {byAmount
            ? `Ej.: con $20, una compra de $200 gana 10 puntos. Entre $${limits.min} y $${limits.max.toLocaleString("es-MX")}.`
            : "Ej.: con 5%, una compra de $200 gana 10 puntos. 0 = este negocio no da puntos."}
        </p>
      </div>
    </fieldset>
  );
}
