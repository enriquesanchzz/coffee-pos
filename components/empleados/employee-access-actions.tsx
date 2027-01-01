"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { textActionClass } from "@/components/layout/module-classes";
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
export function EmployeeAccessActions({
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
    <>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap gap-x-5">
        {openSessions > 0 && (
          <button type="button" disabled={isPending} onClick={() => setConfirm("sesiones")} className={textActionClass}>
            Cerrar sus sesiones
          </button>
        )}
        {hasMfa && (
          <button type="button" disabled={isPending} onClick={() => setConfirm("mfa")} className={textActionClass}>
            Quitar verificación en dos pasos
          </button>
        )}
      </div>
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
    </>
  );
}
