"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { WhatsAppMessageKind, WhatsAppMessageStatus } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatDateTime } from "@/lib/time";
import { toWhatsAppNumber } from "@/lib/utils";
import { WHATSAPP_STATUS_LABELS, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";
import {
  clearWhatsAppCredentials as clearWhatsAppCredentialsAction,
  retryWhatsAppMessage as retryWhatsAppMessageAction,
  runWhatsAppDailyNow as runWhatsAppDailyNowAction,
  saveWhatsAppSettings as saveWhatsAppSettingsAction,
  sendWhatsAppTest as sendWhatsAppTestAction,
} from "@/actions/whatsapp";
import { SettingsCard, useSyncedState } from "./settings-card";

const saveWhatsAppSettings = withActionErrors(saveWhatsAppSettingsAction);
const clearWhatsAppCredentials = withActionErrors(clearWhatsAppCredentialsAction);
const sendWhatsAppTest = withActionErrors(sendWhatsAppTestAction);
const runWhatsAppDailyNow = withActionErrors(runWhatsAppDailyNowAction);
const retryWhatsAppMessage = withActionErrors(retryWhatsAppMessageAction);

export type WhatsAppAdminState = {
  whatsappPhone: string | null;
  businessPhone: string | null;
  enabled: boolean;
  ready: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  tokenTail: string | null;
  hasAppSecret: boolean;
  verifyToken: string;
  webhookUrl: string | null;
  sendOrders: boolean;
  sendWelcome: boolean;
  sendReminders: boolean;
  sendBirthdays: boolean;
  sendStockAlerts: boolean;
  sendAbandonedCarts: boolean;
  sendSurveys: boolean;
  dailyHour: number;
  messages: {
    id: string;
    kind: WhatsAppMessageKind;
    status: WhatsAppMessageStatus;
    error: string | null;
    phone: string;
    to: string | null;
    folio: string | null;
    preview: string;
    createdAt: string;
  }[];
};

const KIND_LABELS: Record<WhatsAppMessageKind, string> = {
  ...Object.fromEntries(Object.entries(WHATSAPP_TEMPLATES).map(([kind, t]) => [kind, t.label])),
  PRUEBA: "Prueba de conexión",
} as Record<WhatsAppMessageKind, string>;

const STATUS_VARIANT: Record<WhatsAppMessageStatus, "default" | "success" | "outline" | "destructive" | "warning"> = {
  PENDIENTE: "warning",
  ENVIADO: "outline",
  ENTREGADO: "success",
  LEIDO: "success",
  FALLIDO: "destructive",
};

const HOURS = Array.from({ length: 13 }, (_, i) => i + 7); // 7–19 h

export function WhatsAppSettings({ state }: { state: WhatsAppAdminState }) {
  const [whatsappPhone, setWhatsappPhone] = useSyncedState(state.whatsappPhone ?? "");
  const [enabled, setEnabled] = useSyncedState(state.enabled);
  const [phoneNumberId, setPhoneNumberId] = useSyncedState(state.phoneNumberId);
  const [businessAccountId, setBusinessAccountId] = useSyncedState(state.businessAccountId);
  const [accessToken, setAccessToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [sendOrders, setSendOrders] = useSyncedState(state.sendOrders);
  const [sendWelcome, setSendWelcome] = useSyncedState(state.sendWelcome);
  const [sendReminders, setSendReminders] = useSyncedState(state.sendReminders);
  const [sendBirthdays, setSendBirthdays] = useSyncedState(state.sendBirthdays);
  const [sendStockAlerts, setSendStockAlerts] = useSyncedState(state.sendStockAlerts);
  const [sendAbandonedCarts, setSendAbandonedCarts] = useSyncedState(state.sendAbandonedCarts);
  const [sendSurveys, setSendSurveys] = useSyncedState(state.sendSurveys);
  const [dailyHour, setDailyHour] = useSyncedState(state.dailyHour);

  async function save() {
    await saveWhatsAppSettings({
      whatsappPhone,
      enabled,
      phoneNumberId,
      businessAccountId,
      accessToken,
      appSecret,
      sendOrders,
      sendWelcome,
      sendReminders,
      sendBirthdays,
      sendStockAlerts,
      sendAbandonedCarts,
      sendSurveys,
      dailyHour,
    });
    setAccessToken("");
    setAppSecret("");
  }

  return (
    <>
      <SettingsCard
        title="Número de la tienda"
        description="El WhatsApp al que escriben los clientes: el botón “Escríbenos” de la tienda en línea lleva aquí."
        onSave={save}
      >
        <div className="flex max-w-sm flex-col gap-1">
          <Label htmlFor="whatsapp-phone">WhatsApp de la tienda (10 dígitos)</Label>
          <Input
            id="whatsapp-phone"
            inputMode="tel"
            placeholder={state.businessPhone ?? "10 dígitos"}
            value={whatsappPhone}
            onChange={(e) => setWhatsappPhone(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Vacío = el teléfono de Configuración → Negocio.</p>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Conexión con Meta"
        description={
          <>
            Datos de la WhatsApp Business Platform (Cloud API) de{" "}
            <a href="https://business.facebook.com/" target="_blank" rel="noopener noreferrer" className="underline">
              Meta Business
            </a>
            . Sin conexión, todo sigue igual: los botones abren WhatsApp con el mensaje escrito.
          </>
        }
        onSave={save}
      >
        <p className="flex items-center gap-2 text-sm">
          Estado:{" "}
          {state.ready ? <Badge variant="success">Conectado</Badge> : <Badge variant="outline">Sin conectar</Badge>}
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <span className="font-medium">Mandar WhatsApp automáticos</span>
            <span className="block text-muted-foreground">Apágalo en cualquier momento para volver a los envíos a mano.</span>
          </span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="whatsapp-phone-number-id">Phone Number ID</Label>
            <Input
              id="whatsapp-phone-number-id"
              inputMode="numeric"
              autoComplete="off"
              value={phoneNumberId}
              onChange={(e) => setPhoneNumberId(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="whatsapp-waba-id">WhatsApp Business Account ID</Label>
            <Input
              id="whatsapp-waba-id"
              inputMode="numeric"
              autoComplete="off"
              value={businessAccountId}
              onChange={(e) => setBusinessAccountId(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="whatsapp-token">Token de acceso (usuario del sistema)</Label>
          <Input
            id="whatsapp-token"
            type="password"
            autoComplete="off"
            placeholder={state.tokenTail ? `Guardado (termina en …${state.tokenTail}). Déjalo vacío para conservarlo.` : "Pega aquí el token permanente"}
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="whatsapp-app-secret">Clave secreta de la app (App Secret)</Label>
          <Input
            id="whatsapp-app-secret"
            type="password"
            autoComplete="off"
            placeholder={state.hasAppSecret ? "Guardada. Déjala vacía para conservarla." : "Para confirmar entregas y lecturas"}
            value={appSecret}
            onChange={(e) => setAppSecret(e.target.value)}
          />
        </div>
        <div className="rounded-md border border-border p-3 text-sm">
          <p className="font-medium">Webhook (para ver “entregado” y “leído”)</p>
          <p className="text-muted-foreground">En Meta → tu app → WhatsApp → Configuración, pega estos dos datos y suscribe el campo “messages”.</p>
          <dl className="mt-2 grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-3">
            <dt className="text-muted-foreground">URL de devolución</dt>
            <dd className="break-all font-mono text-xs">{state.webhookUrl ?? "Falta el dominio público (NEXT_PUBLIC_SITE_URL)."}</dd>
            <dt className="text-muted-foreground">Token de verificación</dt>
            <dd className="break-all font-mono text-xs">{state.verifyToken}</dd>
          </dl>
        </div>
        {(state.tokenTail || state.hasAppSecret) && <ClearCredentialsButton />}
      </SettingsCard>

      <SettingsCard
        title="Avisos automáticos"
        description="Qué sale solo cuando WhatsApp está conectado. Recordatorios y cumpleaños son de marketing: solo se mandan a clientes que aceptaron recibir WhatsApp."
        onSave={save}
      >
        <Toggle
          checked={sendOrders}
          onChange={setSendOrders}
          title="Pedidos en línea"
          text="Al recibir el pedido, cuando está listo o va en camino, y si se cancela."
        />
        <Toggle
          checked={sendWelcome}
          onChange={setSendWelcome}
          title="Tarjeta y bienvenida"
          text="Su tarjeta de lealtad al registrarse en caja (si aceptó WhatsApp) o al confirmar su registro en línea; su cupón de bienvenida cuando se activa con su primera compra; y el botón “Enviar tarjeta” la manda directo."
        />
        <Toggle
          checked={sendReminders}
          onChange={setSendReminders}
          title="Recordatorios de recompra"
          text="Los de Clientes → Recordatorios, una vez al día. Los que salen solos ya no aparecen ahí."
        />
        <Toggle
          checked={sendBirthdays}
          onChange={setSendBirthdays}
          title="Cumpleaños"
          text="Felicitación con su cupón de cumpleaños (Clientes → Lealtad), el día que se entrega."
        />
        <Toggle
          checked={sendStockAlerts}
          onChange={setSendStockAlerts}
          title="Avísame cuando llegue"
          text="A quien lo pidió en la tienda en línea, en cuanto vuelve a haber existencia de esa opción (de 9 a 20 h)."
        />
        <Toggle
          checked={sendAbandonedCarts}
          onChange={setSendAbandonedCarts}
          title="Carritos sin terminar"
          text="Un recordatorio con el link a su carrito, unas horas después de dejarlo sin pedir (de 9 a 20 h). Es de marketing: solo a clientes que aceptaron recibir WhatsApp."
        />
        <Toggle
          checked={sendSurveys}
          onChange={setSendSurveys}
          title="Encuesta después de la entrega"
          text="Un día después de entregar un pedido de la tienda, el link para calificarlo y opinar de sus productos (de 9 a 20 h). Es de marketing: solo a clientes que aceptaron recibir WhatsApp."
        />
        <div className="flex max-w-xs flex-col gap-1">
          <Label htmlFor="whatsapp-daily-hour">Hora de recordatorios y cumpleaños</Label>
          <Select id="whatsapp-daily-hour" value={String(dailyHour)} onChange={(e) => setDailyHour(Number(e.target.value))}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h}:00
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">Si la Mac estaba apagada, salen al encenderla (hasta las 8 p. m.).</p>
        </div>
      </SettingsCard>

      {state.ready && <TestCard />}

      <TemplatesCard />

      <MessagesCard messages={state.messages} />
    </>
  );
}

function Toggle({ checked, onChange, title, text }: { checked: boolean; onChange: (v: boolean) => void; title: string; text: string }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-medium">{title}</span>
        <span className="block text-muted-foreground">{text}</span>
      </span>
    </label>
  );
}

function useAction() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  function run(task: () => Promise<string | null>) {
    setError(null);
    startTransition(async () => {
      try {
        const ok = await task();
        if (ok) notify(ok);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo completar.");
      }
    });
  }
  return { error, setError, isPending, run };
}

function ClearCredentialsButton() {
  const { error, isPending, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="w-fit text-destructive"
        disabled={isPending}
        onClick={() =>
          run(async () => {
            await clearWhatsAppCredentials();
            return "Token y clave borrados; WhatsApp desconectado.";
          })
        }
      >
        Borrar token y clave
      </Button>
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  );
}

function TestCard() {
  const [phone, setPhone] = useState("");
  const { error, setError, isPending, run } = useAction();
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h3">Probar</CardTitle>
        <p className="text-sm text-muted-foreground">
          La prueba usa la plantilla “hello_world” que Meta crea en toda cuenta nueva (en inglés).
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="whatsapp-test-phone">Mandar prueba a</Label>
            <Input id="whatsapp-test-phone" inputMode="tel" placeholder="10 dígitos" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <Button
            type="button"
            disabled={isPending || !phone.trim()}
            onClick={() =>
              run(async () => {
                const result = await sendWhatsAppTest({ phone });
                if (result.status === "FALLIDO" || result.status === "PENDIENTE") {
                  setError(result.error ?? "No se pudo mandar.");
                  return null;
                }
                return "Prueba enviada. Revisa ese WhatsApp.";
              })
            }
          >
            Mandar prueba
          </Button>
        </div>
        <div className="flex flex-col gap-1 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={isPending}
            onClick={() =>
              run(async () => {
                const result = await runWhatsAppDailyNow();
                if (!result.ran) {
                  setError(result.reason ?? "No se mandó nada.");
                  return null;
                }
                return `Listo: ${result.reminders} recordatorio(s) y ${result.birthdays} felicitación(es).`;
              })
            }
          >
            Revisar recordatorios y cumpleaños ahora
          </Button>
          <p className="text-xs text-muted-foreground">Lo mismo que pasa solo cada día; no repite lo que ya salió.</p>
        </div>
        {error && <Alert variant="error">{error}</Alert>}
      </CardContent>
    </Card>
  );
}

function TemplatesCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h3">Plantillas para Meta</CardTitle>
        <p className="text-sm text-muted-foreground">
          Meta solo deja iniciar una conversación con plantillas aprobadas. Créalas en el Administrador de WhatsApp →
          Plantillas de mensajes con este nombre, idioma <span className="font-medium">Spanish (MEX)</span> y categoría. El
          texto se puede ajustar, pero cada variable {"{{n}}"} debe seguir siendo lo mismo.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col divide-y divide-border">
        {Object.values(WHATSAPP_TEMPLATES).map((t) => (
          <div key={t.name} className="flex flex-col gap-1 py-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{t.name}</span>
              <Badge variant={t.category === "MARKETING" ? "warning" : "outline"}>{t.category === "MARKETING" ? "Marketing" : "Utilidad"}</Badge>
              <span className="text-muted-foreground">{t.label}</span>
            </p>
            <p className="rounded-md bg-muted px-3 py-2">{t.body}</p>
            <p className="text-xs text-muted-foreground">
              Ejemplos: {t.example.map((e, i) => `{{${i + 1}}} ${e}`).join(" · ")}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function MessagesCard({ messages }: { messages: WhatsAppAdminState["messages"] }) {
  const { error, setError, isPending, run } = useAction();
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h3">Últimos mensajes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {messages.length === 0 && <p className="text-sm text-muted-foreground">Todavía no sale ningún WhatsApp automático.</p>}
        {error && <Alert variant="error">{error}</Alert>}
        <ul className="flex flex-col divide-y divide-border">
          {messages.map((m) => {
            const digits = toWhatsAppNumber(m.phone);
            return (
              <li key={m.id} className="flex flex-col gap-1 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_VARIANT[m.status]}>{WHATSAPP_STATUS_LABELS[m.status]}</Badge>
                  <span className="font-medium">{KIND_LABELS[m.kind]}</span>
                  <span className="text-muted-foreground">
                    {m.folio ? `${m.folio} · ` : ""}
                    {m.to ?? `+${m.phone}`} · {formatDateTime(m.createdAt)}
                  </span>
                </p>
                <p className="text-muted-foreground">{m.preview}</p>
                {m.error && <p className="text-destructive">{m.error}</p>}
                {m.status === "FALLIDO" && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() =>
                        run(async () => {
                          const result = await retryWhatsAppMessage({ messageId: m.id });
                          // Volvió a fallar: decirlo junto a la lista (antes no se avisaba nada).
                          if (result.status === "FALLIDO") {
                            setError(`No se pudo reenviar: ${result.error ?? "WhatsApp no respondió."}`);
                            return null;
                          }
                          return "Reintento enviado.";
                        })
                      }
                    >
                      Reintentar
                    </Button>
                    {digits && m.kind !== "PRUEBA" && (
                      <a
                        href={`https://wa.me/${digits}?text=${encodeURIComponent(m.preview)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center rounded-md border border-border px-3 hover:bg-muted"
                      >
                        Mandar a mano
                      </a>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
