"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IdCard } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
export function EmployeeBadgeCard({ employeeId, employeeName, hasBadge }: { employeeId: string; employeeName: string; hasBadge: boolean }) {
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
    // Mismo ancho que el formulario del empleado (max-w-xl + p-6).
    <div className="mx-auto max-w-xl px-6 pb-6">
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IdCard className="h-5 w-5" aria-hidden="true" />
          Tarjeta de empleado
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Para identificarse en el POS pasando la tarjeta por el lector, en vez de teclear el PIN. La tarjeta tiene su
          propio código: quien la vea no conoce el PIN. No sirve para autorizar descuentos ni anulaciones (eso sigue
          pidiendo PIN).
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <Alert variant="error">{error}</Alert>}
        {hasBadge ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/empleados/${employeeId}/tarjeta`} target="_blank" className={buttonVariants({ variant: "default" })}>
              Imprimir tarjeta
            </Link>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => setConfirm("reemplazar")}>
              Reemplazar (perdida o robada)
            </Button>
            <Button type="button" variant="ghost" className="text-destructive" disabled={isPending} onClick={() => setConfirm("quitar")}>
              Quitar tarjeta
            </Button>
          </div>
        ) : (
          <div>
            <Button type="button" disabled={isPending} onClick={() => run(() => generateEmployeeBadge(employeeId), "Tarjeta generada.")}>
              {isPending ? "Generando…" : "Generar tarjeta"}
            </Button>
          </div>
        )}
      </CardContent>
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
    </Card>
    </div>
  );
}
