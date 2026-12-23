"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  confirmTotpEnrollment as confirmTotpEnrollmentAction,
  disableTotp as disableTotpAction,
  regenerateRecoveryCodes as regenerateRecoveryCodesAction,
  revokeMyOtherSessions as revokeMyOtherSessionsAction,
  revokeMySession as revokeMySessionAction,
  startTotpEnrollment as startTotpEnrollmentAction,
} from "@/actions/account";

const startTotpEnrollment = withActionErrors(startTotpEnrollmentAction);
const confirmTotpEnrollment = withActionErrors(confirmTotpEnrollmentAction);
const disableTotp = withActionErrors(disableTotpAction);
const regenerateRecoveryCodes = withActionErrors(regenerateRecoveryCodesAction);
const revokeMySession = withActionErrors(revokeMySessionAction);
const revokeMyOtherSessions = withActionErrors(revokeMyOtherSessionsAction);

function useRunner() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  function run(task: () => Promise<string | void>) {
    setError(null);
    startTransition(async () => {
      try {
        const message = await task();
        if (message) notify(message);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo completar.");
      }
    });
  }
  return { error, isPending, run };
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3" data-testid="codigos-respaldo">
      <p className="text-sm font-medium">Códigos de respaldo</p>
      <p className="text-sm text-muted-foreground">
        Guárdalos en un lugar seguro (impresos o en tu gestor de contraseñas). Cada uno sirve una sola vez para entrar
        si no tienes el teléfono. No se volverán a mostrar.
      </p>
      <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
        {codes.map((code) => (
          <li key={code} className="rounded bg-muted px-2 py-1 text-center">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>
          Copiar
        </Button>
        <Button type="button" onClick={onDone}>
          Ya los guardé
        </Button>
      </div>
    </div>
  );
}

export function MfaCard({
  enabled,
  enabledAt,
  remainingCodes,
  required,
}: {
  enabled: boolean;
  enabledAt: string | null;
  remainingCodes: number;
  required: boolean;
}) {
  const { error, isPending, run } = useRunner();
  const [enrollment, setEnrollment] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"desactivar" | "regenerar" | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
          Verificación en dos pasos
          {enabled ? <Badge variant="success">Activa</Badge> : <Badge variant="outline">Inactiva</Badge>}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Además del password, al entrar a Administración se pide un código de 6 números de una app en tu teléfono
          (Google Authenticator, Microsoft Authenticator, 1Password…). Si alguien conoce tu password, sin el teléfono no
          entra.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <Alert variant="error">{error}</Alert>}

        {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}

        {!enabled && !enrollment && !codes && (
          <Button
            type="button"
            className="self-start"
            disabled={isPending}
            onClick={() =>
              run(async () => {
                setEnrollment(await startTotpEnrollment());
                setCode("");
              })
            }
          >
            Activar verificación en dos pasos
          </Button>
        )}

        {!enabled && enrollment && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const result = await confirmTotpEnrollment({ code });
                setEnrollment(null);
                setCodes(result.recoveryCodes);
                return "Verificación en dos pasos activada";
              });
            }}
          >
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Abre tu app de autenticación y agrega una cuenta nueva.</li>
              <li>Escanea este código QR (o escribe la clave a mano).</li>
              <li>Escribe el código de 6 números que te muestra la app.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL generada en el servidor */}
            <img src={enrollment.qrDataUrl} alt="Código QR para la app de autenticación" width={220} height={220} className="rounded border border-border bg-white p-1" />
            <p className="text-sm">
              Clave:{" "}
              <code className="break-all rounded bg-muted px-1 font-mono" data-testid="totp-clave">
                {enrollment.secret.replace(/(.{4})/g, "$1 ").trim()}
              </code>
            </p>
            <div className="flex max-w-xs flex-col gap-1">
              <Label htmlFor="totp-confirm">Código de la app</Label>
              <Input
                id="totp-confirm"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isPending || code.length !== 6}>
                Confirmar y activar
              </Button>
              <Button type="button" variant="outline" onClick={() => setEnrollment(null)}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        {enabled && !codes && (
          <>
            <p className="text-sm">
              Activa desde {enabledAt}. Te quedan <strong>{remainingCodes}</strong> códigos de respaldo sin usar.
            </p>
            {remainingCodes <= 2 && (
              <Alert variant="warning">Te quedan pocos códigos de respaldo: genera nuevos.</Alert>
            )}
            {mode ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    if (mode === "desactivar") {
                      await disableTotp({ code });
                      setMode(null);
                      return "Verificación en dos pasos desactivada";
                    }
                    const result = await regenerateRecoveryCodes({ code });
                    setMode(null);
                    setCodes(result.recoveryCodes);
                    return "Códigos de respaldo nuevos";
                  });
                }}
              >
                <div className="flex max-w-xs flex-col gap-1">
                  <Label htmlFor="totp-current">Código actual de tu app (o uno de respaldo)</Label>
                  <Input id="totp-current" autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant={mode === "desactivar" ? "destructive" : "default"} disabled={isPending || code.trim().length < 6}>
                    {mode === "desactivar" ? "Desactivar" : "Generar códigos nuevos"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setMode(null)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => { setCode(""); setMode("regenerar"); }}>
                  Generar códigos de respaldo nuevos
                </Button>
                {!required && (
                  <Button type="button" variant="outline" onClick={() => { setCode(""); setMode("desactivar"); }}>
                    Desactivar
                  </Button>
                )}
              </div>
            )}
            {required && (
              <p className="text-xs text-muted-foreground">
                Configuración → Seguridad la exige para todos los administradores: no se puede desactivar.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

type SessionRow = { id: string; device: string; ip: string | null; mfa: boolean; createdAt: string; lastSeenAt: string; current: boolean };

export function SessionsCard({ sessions }: { sessions: SessionRow[] }) {
  const { error, isPending, run } = useRunner();
  const others = sessions.filter((s) => !s.current).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
          Sesiones abiertas
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Dónde está abierta tu sesión de Administración. Si no reconoces una, ciérrala y cambia tu password.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <Alert variant="error">{error}</Alert>}
        <ul className="divide-y divide-border rounded-md border border-border" data-testid="sesiones">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {s.device}
                  {s.current && <Badge variant="success" className="ml-2">Esta sesión</Badge>}
                  {s.mfa && <Badge variant="outline" className="ml-2">Con código</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.ip ? `IP ${s.ip} · ` : ""}Entró {s.createdAt} · Última actividad {s.lastSeenAt}
                </p>
              </div>
              {!s.current && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    run(async () => {
                      await revokeMySession({ sessionId: s.id });
                      return "Sesión cerrada";
                    })
                  }
                >
                  Cerrar
                </Button>
              )}
            </li>
          ))}
        </ul>
        {others > 0 && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={isPending}
            onClick={() =>
              run(async () => {
                const { count } = await revokeMyOtherSessions();
                return count === 1 ? "Se cerró 1 sesión" : `Se cerraron ${count} sesiones`;
              })
            }
          >
            Cerrar todas las demás
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
