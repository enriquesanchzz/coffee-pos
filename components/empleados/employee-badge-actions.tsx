"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { textActionClass } from "@/components/layout/module-classes";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  generateEmployeeBadge as generateEmployeeBadgeAction,
  removeEmployeeBadge as removeEmployeeBadgeAction,
} from "@/actions/employees";

const generateEmployeeBadge = withActionErrors(generateEmployeeBadgeAction);
const removeEmployeeBadge = withActionErrors(removeEmployeeBadgeAction);

// Tarjeta de empleado para el PIN por venta: el lector del POS la lee en vez
// de teclear el PIN. El código es propio de la tarjeta (no es el PIN).
export function EmployeeBadgeActions({ employeeId, employeeName, hasBadge }: { employeeId: string; employeeName: string; hasBadge: boolean }) {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"reemplazar" | "quitar" | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(task: () => Promise<void>, ok: string) {
    setError(null);
    setConfirm(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo actualizar la tarjeta.");
      }
    });
  }

  return (
    <>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap gap-x-5">
        {hasBadge ? (
          <>
            <Link href={`/empleados/${employeeId}/tarjeta`} target="_blank" className={textActionClass}>
              Imprimir tarjeta
            </Link>
            <button type="button" disabled={isPending} onClick={() => setConfirm("reemplazar")} className={textActionClass}>
              Reemplazar tarjeta
            </button>
            <button type="button" disabled={isPending} onClick={() => setConfirm("quitar")} className={textActionClass}>
              Quitar tarjeta
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={isPending}
            onClick={() => run(() => generateEmployeeBadge(employeeId), "Tarjeta lista para imprimir.")}
            className={textActionClass}
          >
            {isPending ? "Haciendo…" : "Hacer su tarjeta"}
          </button>
        )}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "quitar" ? "¿Quitar la tarjeta?" : "¿Reemplazar la tarjeta?"}
        message={
          confirm === "quitar"
            ? `La tarjeta actual de ${employeeName} dejará de funcionar y tendrá que entrar con su PIN.`
            : `La tarjeta actual de ${employeeName} dejará de funcionar. Imprime la nueva después.`
        }
        confirmLabel={confirm === "quitar" ? "Quitar tarjeta" : "Reemplazar"}
        destructive
        onConfirm={() =>
          confirm === "quitar"
            ? run(() => removeEmployeeBadge(employeeId), "Tarjeta quitada.")
            : run(() => generateEmployeeBadge(employeeId), "Tarjeta reemplazada: imprime la nueva.")
        }
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
