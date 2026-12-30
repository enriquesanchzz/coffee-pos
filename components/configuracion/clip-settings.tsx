"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatDateTime } from "@/lib/time";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import {
  clearClipKeys as clearClipKeysAction,
  saveClipSettings as saveClipSettingsAction,
  testClip as testClipAction,
} from "@/actions/clip";
import { SettingsCard, useSyncedState } from "./settings-card";

const saveClipSettings = withActionErrors(saveClipSettingsAction);
const clearClipKeys = withActionErrors(clearClipKeysAction);
const testClip = withActionErrors(testClipAction);

// Nada secreto llega aquí: de las claves, solo si están guardadas.
export type ClipAdminState = {
  enabled: boolean;
  keysSaved: boolean;
  // Guardadas, pero ya no se pueden leer (cambió SESSION_SECRET).
  keysLost: boolean;
  domainReady: boolean;
  lastError: string | null;
  lastErrorAt: string | null;
};

export function ClipSettings({ state }: { state: ClipAdminState }) {
  const [enabled, setEnabled] = useSyncedState(state.enabled);
  const [apiKey, setApiKey] = useState("");
  const [secretKey, setSecretKey] = useState("");

  async function save() {
    await saveClipSettings({ enabled, apiKey, secretKey });
    setApiKey("");
    setSecretKey("");
  }

  const on = state.enabled && state.keysSaved && state.domainReady;
  const placeholder = state.keysSaved ? "Guardada. Déjala vacía para conservarla." : "";
  return (
    <>
      <SettingsCard
        title="Pago con Clip"
        description={`El cliente elige pagar al recibir, como siempre, o en línea con tarjeta. Si elige en línea, paga en la página de Clip y tiene ${PAY_WINDOW_MINUTES} minutos para hacerlo.`}
        onSave={save}
      >
        <p className="flex items-center gap-2 text-sm">
          Estado: {on ? <Badge variant="success">Activo en la tienda</Badge> : <Badge variant="outline">Apagado</Badge>}
        </p>
        {!state.domainReady && (
          <Alert variant="warning">
            Falta el dominio público con https en el servidor (NEXT_PUBLIC_SITE_URL). Sin él, Clip no puede regresar al cliente a su pedido.
          </Alert>
        )}
        {state.keysLost && (
          <Alert variant="error">Las claves guardadas ya no se pueden leer porque cambió SESSION_SECRET. Escríbelas otra vez.</Alert>
        )}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <span className="font-medium">Ofrecer pago en línea en la tienda</span>
            <span className="block text-muted-foreground">Apagado, los pedidos se pagan solo al recogerlos o recibirlos.</span>
          </span>
        </label>
        <div className="flex flex-col gap-1">
          <Label htmlFor="clip-api-key">Clave API</Label>
          <Input
            id="clip-api-key"
            type="password"
            autoComplete="off"
            placeholder={placeholder}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="clip-secret-key">Clave secreta</Label>
          <Input
            id="clip-secret-key"
            type="password"
            autoComplete="off"
            placeholder={placeholder}
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Con estas claves se puede cobrar y reembolsar en tu cuenta: no las compartas. Se guardan cifradas y no se vuelven a mostrar.
          </p>
        </div>
        {state.lastError && (
          <Alert variant="error">
            Último error ({formatDateTime(state.lastErrorAt!)}): {state.lastError}
          </Alert>
        )}
        {state.keysSaved && <ClipActions />}
      </SettingsCard>

      <Card>
        <CardHeader>
          <CardTitle as="h3">Cómo activarlo</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            <li>
              En tu panel de Clip abre el <span className="font-medium">Panel de Desarrollador</span>, elige{" "}
              <span className="font-medium">Crear credencial</span> y copia su clave API y su clave secreta de producción (no las de prueba,
              que empiezan con test_).
            </li>
            <li>
              Pégalas arriba, guarda y toca <span className="font-medium">Probar conexión</span>. No se cobra nada.
            </li>
            <li>Activa el pago en línea y haz una compra real de poco monto en la tienda: Clip no tiene modo de prueba para esta página.</li>
            <li>
              En <span className="font-medium">Pedidos en línea</span> revisa que diga Pagado en línea, y cancélalo para probar el reembolso.
            </li>
          </ol>
        </CardContent>
      </Card>
    </>
  );
}

function ClipActions() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(task: () => Promise<string>) {
    setError(null);
    startTransition(async () => {
      try {
        notify(await task());
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo completar.");
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() =>
            run(async () => {
              const result = await testClip();
              if (!result.ok) throw new Error(result.error ?? "Clip no aceptó las claves.");
              return "Conexión con Clip correcta.";
            })
          }
        >
          Probar conexión
        </Button>
        <Button
          type="button"
          variant="outline"
          className="text-destructive"
          disabled={isPending}
          onClick={() =>
            run(async () => {
              await clearClipKeys();
              return "Claves borradas; pago en línea apagado.";
            })
          }
        >
          Borrar claves
        </Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  );
}
