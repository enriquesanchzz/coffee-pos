"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resetSettingsSection as resetSettingsSectionAction,
  updateSecuritySettings as updateSecuritySettingsAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import type { BusinessSettings } from "@/lib/settings-shared";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateSecuritySettings = withActionErrors(updateSecuritySettingsAction);
const resetSettingsSection = withActionErrors(resetSettingsSectionAction);

export function SecuritySettingsForm({ initial }: { initial: BusinessSettings }) {
  const [attempts, setAttempts] = useSyncedState(String(initial.pinMaxAttempts));
  const [lockMinutes, setLockMinutes] = useSyncedState(String(initial.pinLockMinutes));
  const [sessionHours, setSessionHours] = useSyncedState(String(initial.sessionHours));
  const [pinPerSale, setPinPerSale] = useSyncedState(initial.requirePinPerSale);
  const [adminMfa, setAdminMfa] = useSyncedState(initial.requireAdminMfa);

  return (
    <SettingsCard
      title="Acceso"
      onSave={() =>
        updateSecuritySettings({
          pinMaxAttempts: Number(attempts),
          pinLockMinutes: Number(lockMinutes),
          sessionHours: Number(sessionHours),
          requirePinPerSale: pinPerSale,
          requireAdminMfa: adminMfa,
        })
      }
      onReset={() => resetSettingsSection("seguridad")}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="pin-attempts">Intentos fallidos antes de bloquear</Label>
          <Input id="pin-attempts" type="number" min="3" max="20" step="1" value={attempts} onChange={(e) => setAttempts(e.target.value)} />
          <p className="text-xs text-muted-foreground">Aplica a PIN y password, desde el mismo equipo. Entre 3 y 20.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="pin-lock">Minutos de bloqueo</Label>
          <Input id="pin-lock" type="number" min="1" max="120" step="1" value={lockMinutes} onChange={(e) => setLockMinutes(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="session-hours">Duración de la sesión (horas)</Label>
          <Input
            id="session-hours"
            type="number"
            min="1"
            max="24"
            step="1"
            value={sessionHours}
            onChange={(e) => setSessionHours(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Después se vuelve a pedir PIN o password. Entre 1 y 24.</p>
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={pinPerSale}
          onChange={(e) => setPinPerSale(e.target.checked)}
        />
        <span>
          <span className="font-medium">Pedir PIN o tarjeta en cada venta</span>
          <span className="block text-muted-foreground">
            Al cobrar o dejar una cuenta en espera, el POS vuelve a preguntar quién atiende: cada venta queda a nombre
            de quien la hizo. Apágalo si atiende una sola persona.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={adminMfa} onChange={(e) => setAdminMfa(e.target.checked)} />
        <span>
          <span className="font-medium">Exigir verificación en dos pasos a los administradores</span>
          <span className="block text-muted-foreground">
            Además del password, piden un código de su app de autenticación para entrar a Administración. Quien no la
            tenga activada solo podrá entrar a Mi cuenta para activarla. Actívala primero en tu propia cuenta.
          </span>
        </span>
      </label>
    </SettingsCard>
  );
}
