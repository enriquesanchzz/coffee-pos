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
import {
  clearSlackWebhook as clearSlackWebhookAction,
  saveSlackSettings as saveSlackSettingsAction,
  sendSlackTest as sendSlackTestAction,
} from "@/actions/slack";
import { SettingsCard, useSyncedState } from "./settings-card";

const saveSlackSettings = withActionErrors(saveSlackSettingsAction);
const clearSlackWebhook = withActionErrors(clearSlackWebhookAction);
const sendSlackTest = withActionErrors(sendSlackTestAction);

// Nada secreto llega aquí: de la URL solo si está guardada y sus últimos 4.
export type SlackAdminState = {
  enabled: boolean;
  ready: boolean;
  urlTail: string | null;
  lastSentAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
};

export function SlackSettings({ state }: { state: SlackAdminState }) {
  const [enabled, setEnabled] = useSyncedState(state.enabled);
  const [webhookUrl, setWebhookUrl] = useState("");

  async function save() {
    await saveSlackSettings({ enabled, webhookUrl });
    setWebhookUrl("");
  }

  return (
    <>
      <SettingsCard
        title="Avisos de pedidos en línea"
        description="Cuando un cliente hace un pedido en la tienda en línea, llega un mensaje al canal de Slack con el folio, el cliente (nombre, teléfono y dirección), los artículos y el total."
        onSave={save}
      >
        <p className="flex items-center gap-2 text-sm">
          Estado:{" "}
          {state.ready ? <Badge variant="success">Conectado</Badge> : <Badge variant="outline">Sin conectar</Badge>}
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <span className="font-medium">Mandar a Slack los pedidos nuevos</span>
            <span className="block text-muted-foreground">
              Apagado, el pedido solo se avisa en Pedidos en línea del POS, como siempre.
            </span>
          </span>
        </label>
        <div className="flex flex-col gap-1">
          <Label htmlFor="slack-webhook">URL del Incoming Webhook</Label>
          <Input
            id="slack-webhook"
            type="password"
            autoComplete="off"
            placeholder={
              state.urlTail
                ? `Guardada (termina en …${state.urlTail}). Déjala vacía para conservarla.`
                : "https://hooks.slack.com/services/…"
            }
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Es secreta: quien la tenga puede escribir en el canal. No se vuelve a mostrar después de guardarla.
          </p>
        </div>
        {(state.lastSentAt || state.lastError) && (
          <div className="flex flex-col gap-1 text-sm">
            {state.lastSentAt && (
              <p className="text-muted-foreground">Último aviso enviado: {formatDateTime(state.lastSentAt)}</p>
            )}
            {state.lastError && (
              <Alert variant="error">
                Último error ({formatDateTime(state.lastErrorAt!)}): {state.lastError}
              </Alert>
            )}
          </div>
        )}
        {state.urlTail && <SlackActions />}
      </SettingsCard>

      <Card>
        <CardHeader>
          <CardTitle as="h3">Cómo conectarlo</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            <li>
              Si aún no tienes Slack, crea un espacio de trabajo gratis en{" "}
              <a href="https://slack.com/get-started" target="_blank" rel="noopener noreferrer" className="underline">
                slack.com/get-started
              </a>{" "}
              y un canal para los pedidos (por ejemplo, #pedidos-tienda).
            </li>
            <li>
              Entra a{" "}
              <a href="https://api.slack.com/apps" target="_blank" rel="noopener noreferrer" className="underline">
                api.slack.com/apps
              </a>{" "}
              → <span className="font-medium">Create New App</span> → <span className="font-medium">From scratch</span>, ponle
              un nombre (por ejemplo, “Pedidos Pata de Perro”) y elige tu espacio de trabajo.
            </li>
            <li>
              En el menú de la app, <span className="font-medium">Incoming Webhooks</span> → actívalo →{" "}
              <span className="font-medium">Add New Webhook to Workspace</span> → elige el canal → Permitir.
            </li>
            <li>
              Copia la <span className="font-medium">Webhook URL</span> (empieza con https://hooks.slack.com/services/), pégala
              arriba, activa el aviso y guarda. Luego toca <span className="font-medium">Mandar prueba</span>.
            </li>
            <li>En el celular, instala Slack y activa las notificaciones de ese canal para enterarte al momento.</li>
          </ol>
        </CardContent>
      </Card>
    </>
  );
}

function SlackActions() {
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
              const result = await sendSlackTest();
              if (!result.ok) throw new Error(result.error ?? "Slack no aceptó el mensaje.");
              return "Prueba enviada: revisa el canal de Slack.";
            })
          }
        >
          Mandar prueba
        </Button>
        <Button
          type="button"
          variant="outline"
          className="text-destructive"
          disabled={isPending}
          onClick={() =>
            run(async () => {
              await clearSlackWebhook();
              return "URL borrada; avisos de Slack apagados.";
            })
          }
        >
          Borrar URL
        </Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  );
}
