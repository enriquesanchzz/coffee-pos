"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { identifyForSale } from "@/actions/session";
import { tooManyAttemptsText } from "@/lib/settings-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useFocusTrap } from "@/components/ui/use-focus-trap";

const ERRORS = {
  vacio: "Escribe tu PIN.",
  pin: "PIN o tarjeta no reconocidos. Intenta de nuevo.",
} as const;

// PIN por venta: popup sobre el POS (que se sigue viendo detrás,
// oscurecido) hasta que alguien se identifica con PIN o tarjeta. No se
// puede cerrar sin identificarse; el servidor también lo exige en cada
// acción de venta (assertPosIdentified). Al confirmar, el POS se refresca
// con quien atiende (barra superior).
export function SaleIdentifyDialog({ lockMinutes }: { lockMinutes: number }) {
  const router = useRouter();
  const notify = useToast();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // El POS de atrás queda inerte y Tab no se sale del diálogo (H6).
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusTrap(rootRef);

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await identifyForSale(pin);
        if (!result.ok) {
          setError(result.error === "bloqueado" ? tooManyAttemptsText(lockMinutes) : ERRORS[result.error]);
          setPin("");
          return;
        }
        notify(`Atiende: ${result.name}`);
        router.refresh();
      } catch {
        setError("Sin conexión con el servidor. Intenta de nuevo.");
      }
    });
  }

  return (
    <div ref={rootRef} className="fixed inset-0 z-[45] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-identify-title"
        className="w-full max-w-sm rounded-xl border border-border bg-background p-5 shadow-xl"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id="sale-identify-title" className="text-lg font-semibold">
            ¿Quién atiende esta venta?
          </h2>
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isPending) submit();
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="pin">PIN o tarjeta de empleado</Label>
            {/* Sin pattern: el lector de la tarjeta escribe aquí su código ("E-…") y Enter. */}
            <Input
              id="pin"
              name="pin"
              type="password"
              inputMode="numeric"
              maxLength={40}
              autoComplete="off"
              autoFocus
              placeholder="Escribe tu PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "pin-error" : undefined}
              className="h-12 text-lg"
            />
          </div>
          {error && (
            <p id="pin-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="h-12" disabled={isPending}>
            {isPending ? "Verificando…" : "Confirmar"}
          </Button>
          <p className="text-xs text-muted-foreground">Teclea tu PIN o pasa tu tarjeta: la venta queda a tu nombre.</p>
        </form>
      </div>
    </div>
  );
}
