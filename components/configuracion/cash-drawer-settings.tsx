"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import {
  saveCashDrawerSettings as saveCashDrawerSettingsAction,
  testCashDrawer as testCashDrawerAction,
} from "@/actions/cash-drawer";
import { withActionErrors } from "@/lib/action-result";
import { CASH_DRAWER_MODES, type CashDrawerMode } from "@/lib/cash-drawer-shared";
import { formatDateTime } from "@/lib/time";
import { SettingsCard, useSyncedState } from "./settings-card";

const saveCashDrawerSettings = withActionErrors(saveCashDrawerSettingsAction);
const testCashDrawer = withActionErrors(testCashDrawerAction);

export type CashDrawerView = {
  mode: CashDrawerMode;
  host: string;
  port: number;
  queue: string;
  pin: number;
  openOnCash: boolean;
  lastOpenedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
};

export function CashDrawerSettings({ initial }: { initial: CashDrawerView }) {
  const router = useRouter();
  const notify = useToast();
  const [mode, setMode] = useSyncedState<CashDrawerMode>(initial.mode);
  const [host, setHost] = useSyncedState(initial.host);
  const [port, setPort] = useSyncedState(String(initial.port));
  const [queue, setQueue] = useSyncedState(initial.queue);
  const [pin, setPin] = useSyncedState(String(initial.pin));
  const [openOnCash, setOpenOnCash] = useSyncedState(initial.openOnCash);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, startTest] = useTransition();
  const dirty =
    mode !== initial.mode ||
    host !== initial.host ||
    port !== String(initial.port) ||
    queue !== initial.queue ||
    pin !== String(initial.pin) ||
    openOnCash !== initial.openOnCash;

  function test() {
    setTestError(null);
    startTest(async () => {
      try {
        const result = await testCashDrawer();
        if (result.ok) notify("Se mandó la señal: el cajón debió abrirse.");
        else setTestError(result.error);
      } catch (err) {
        setTestError(err instanceof Error ? err.message : "No se pudo probar el cajón.");
      }
      router.refresh();
    });
  }

  return (
    <SettingsCard
      title="Cajón de dinero"
      description="El cajón se conecta a la impresora de tickets; el sistema le manda la señal para abrirse."
      onSave={() =>
        saveCashDrawerSettings({ mode, host, port: Number(port), queue, pin: Number(pin), openOnCash })
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor="drawer-mode">Conexión</Label>
          <Select id="drawer-mode" value={mode} onChange={(e) => setMode(e.target.value as CashDrawerMode)}>
            {Object.entries(CASH_DRAWER_MODES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        {mode === "RED" ? (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="drawer-host">IP de la impresora</Label>
              <Input id="drawer-host" value={host} placeholder="192.168.1.50" onChange={(e) => setHost(e.target.value)} />
              <p className="text-xs text-muted-foreground">Sale en la hoja de prueba de la impresora (botón FEED al encenderla).</p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="drawer-port">Puerto</Label>
              <Input id="drawer-port" type="number" min="1" max="65535" value={port} onChange={(e) => setPort(e.target.value)} />
              <p className="text-xs text-muted-foreground">Casi siempre 9100.</p>
            </div>
          </>
        ) : null}
        {mode === "USB" ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <Label htmlFor="drawer-queue">Nombre de la impresora en la computadora</Label>
            <Input id="drawer-queue" value={queue} placeholder="EPSON_TM_T20III" onChange={(e) => setQueue(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              El de la computadora donde corre el sistema (en Mac: Terminal → <code>lpstat -p</code>). Ver docs/cajon.md.
            </p>
          </div>
        ) : null}
        {mode !== "APAGADO" ? (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="drawer-pin">Conector del cajón</Label>
              <Select id="drawer-pin" value={pin} onChange={(e) => setPin(e.target.value)}>
                <option value="0">Pin 2 (casi todos los cajones)</option>
                <option value="1">Pin 5</option>
              </Select>
              <p className="text-xs text-muted-foreground">Si “Probar” no lo abre, cambia de pin.</p>
            </div>
            <label className="flex items-start gap-2 self-center text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={openOnCash}
                onChange={(e) => setOpenOnCash(e.target.checked)}
              />
              <span>
                Abrir solo al cobrar o devolver en efectivo y al registrar retiros o ingresos
                <span className="block text-xs text-muted-foreground">Con tarjeta o transferencia no se abre.</span>
              </span>
            </label>
          </>
        ) : null}
      </div>
      {initial.mode !== "APAGADO" ? (
        <div className="mt-4 flex flex-col gap-2 border-t pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={test} disabled={testing || dirty}>
              {testing ? "Probando…" : "Probar: abrir el cajón"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {dirty
                ? "Guarda los cambios antes de probar."
                : initial.lastOpenedAt
                  ? `Última vez que abrió: ${formatDateTime(new Date(initial.lastOpenedAt))}`
                  : "Aún no se ha abierto desde el sistema."}
            </p>
          </div>
          {testError ? <Alert variant="error">{testError}</Alert> : null}
          {!testError && initial.lastError && initial.lastErrorAt ? (
            <Alert variant="error">
              Último error ({formatDateTime(new Date(initial.lastErrorAt))}): {initial.lastError}
            </Alert>
          ) : null}
        </div>
      ) : null}
    </SettingsCard>
  );
}
