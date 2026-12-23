"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  resetEmployeeMfa as resetEmployeeMfaAction,
  revokeEmployeeSessions as revokeEmployeeSessionsAction,
} from "@/actions/account";

const resetEmployeeMfa = withActionErrors(resetEmployeeMfaAction);
const revokeEmployeeSessions = withActionErrors(revokeEmployeeSessionsAction);

// Acceso a Administración de otro empleado: quitarle la verificación en dos
// pasos (perdió el teléfono y los códigos) o cerrar sus sesiones abiertas.
export function EmployeeAccessCard({
  actorId,
  employeeId,
  employeeName,
  hasMfa,
  openSessions,
}: {
  actorId: string;
  employeeId: string;
  employeeName: string;
  hasMfa: boolean;
  openSessions: number;
}) {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"mfa" | "sesiones" | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(task: () => Promise<unknown>, ok: string) {
    setError(null);
    setConfirm(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo completar.");
      }
    });
  }

  return (
    <div className="mx-auto max-w-xl px-6 pb-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            Acceso a Administración
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {hasMfa ? "Tiene la verificación en dos pasos activa. " : ""}
            {openSessions === 1 ? "Tiene 1 sesión abierta." : `Tiene ${openSessions} sesiones abiertas.`}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            {openSessions > 0 && (
              <Button type="button" variant="outline" disabled={isPending} onClick={() => setConfirm("sesiones")}>
                Cerrar sus sesiones
              </Button>
            )}
            {hasMfa && (
              <Button type="button" variant="outline" disabled={isPending} onClick={() => setConfirm("mfa")}>
                Quitar verificación en dos pasos
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirm === "sesiones"}
        title="Cerrar sesiones"
        message={`${employeeName} tendrá que volver a entrar a Administración en todos sus equipos.`}
        confirmLabel="Cerrar sesiones"
        onConfirm={() => run(() => revokeEmployeeSessions({ employeeId: actorId, targetId: employeeId }), "Sesiones cerradas")}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "mfa"}
        title="Quitar verificación en dos pasos"
        destructive
        message={`Úsalo solo si ${employeeName} perdió su teléfono y sus códigos de respaldo. Se cierran sus sesiones; al entrar de nuevo solo pedirá password y tendrá que volver a activarla en Mi cuenta.`}
        confirmLabel="Quitar"
        onConfirm={() => run(() => resetEmployeeMfa({ employeeId: actorId, targetId: employeeId }), "Verificación quitada")}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
