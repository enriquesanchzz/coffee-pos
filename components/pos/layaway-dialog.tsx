"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Dialog } from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatCurrency } from "@/lib/utils";
import { withActionErrors } from "@/lib/action-result";
import { createLayawayAction as createLayawayActionRaw } from "@/actions/layaways";
import {
  LAYAWAY_DEFAULT_DAYS,
  LAYAWAY_DUE_DAYS,
  LAYAWAY_MIN_FIRST_PERCENT,
  minFirstPayment,
  type LayawayMethod,
} from "@/lib/layaways-shared";
import type { CartLine } from "./cart-store";
import type { CustomerOption } from "@/lib/customers";

const createLayaway = withActionErrors(createLayawayActionRaw);

const METHOD_OPTIONS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
] as const;

const DAY_OPTIONS = LAYAWAY_DUE_DAYS.map((d) => ({ value: String(d), label: `${d} días` }));

// "Apartar" en la caja (lib/layaways.ts): lo de la cuenta queda apartado
// para el cliente con un primer abono.
export function LayawayDialog({
  open,
  onOpenChange,
  lines,
  customer,
  employeeId,
  shiftId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: CartLine[];
  customer: CustomerOption | null;
  employeeId: string;
  shiftId: string;
  onCreated: (result: { folio: string; remaining: number }) => void;
}) {
  const total = Math.round(lines.reduce((s, l) => s + l.unitBasePrice * l.quantity, 0) * 100) / 100;
  const min = minFirstPayment(total);
  const [days, setDays] = useState(String(LAYAWAY_DEFAULT_DAYS));
  const [method, setMethod] = useState<LayawayMethod>("EFECTIVO");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const notPetShop = lines.filter(
    (l) => (l.businessUnit && l.businessUnit !== "PET_SHOP") || l.modifiers.length > 0 || l.extraIngredients.length > 0
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = Number(amount);
    startTransition(async () => {
      try {
        const result = await createLayaway({
          employeeId,
          shiftId,
          customerId: customer!.id,
          items: lines.map((l) => ({ productVariantId: l.productVariantId, quantity: l.quantity })),
          dueDays: Number(days),
          payment: { method, amount: value, note: method === "TRANSFERENCIA" ? note : undefined },
        });
        setAmount("");
        setNote("");
        onCreated(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo hacer el apartado.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Apartar">
      {!customer ? (
        <div className="flex flex-col gap-3">
          <Alert variant="warning">Para apartar, primero busca o crea al cliente en la cuenta.</Alert>
          <Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>
            Entendido
          </Button>
        </div>
      ) : notPetShop.length > 0 ? (
        <div className="flex flex-col gap-3">
          <Alert variant="warning">
            Solo se apartan productos de Pet Shop. Quita de la cuenta: {notPetShop.map((l) => l.productName).join(", ")}.
          </Alert>
          <Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>
            Entendido
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" data-testid="apartar-form">
          <div className="rounded-md bg-muted p-3 text-sm">
            <p>
              Para <span className="font-semibold">{customer.name}</span>
            </p>
            <p>
              Total <span className="font-semibold tabular-nums">{formatCurrency(total)}</span> ·{" "}
              {lines.reduce((s, l) => s + l.quantity, 0)} piezas
            </p>
            <p className="text-muted-foreground">Las piezas quedan apartadas: ni la caja ni la tienda en línea las venden.</p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Plazo para liquidar</span>
            <SegmentedControl label="Plazo para liquidar" options={DAY_OPTIONS} value={days} onChange={setDays} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="apartado-abono">Primer abono</Label>
            <Input
              id="apartado-abono"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={min.toFixed(2)}
              className="h-11"
              required
            />
            <p className="text-sm text-muted-foreground">
              Mínimo {formatCurrency(min)} ({LAYAWAY_MIN_FIRST_PERCENT}%).{" "}
              <button type="button" className="underline" onClick={() => setAmount(min.toFixed(2))}>
                Usar el mínimo
              </button>
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Forma de pago</span>
            <SegmentedControl label="Forma de pago del abono" options={METHOD_OPTIONS} value={method} onChange={setMethod} />
          </div>
          {method === "TRANSFERENCIA" && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="apartado-referencia">Banco o referencia (opcional)</Label>
              <Input id="apartado-referencia" value={note} onChange={(e) => setNote(e.target.value)} className="h-11" maxLength={120} />
            </div>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" className="h-11 flex-1" disabled={isPending}>
              {isPending ? "Apartando…" : "Apartar"}
            </Button>
          </div>
          <Link href="/apartados" className={buttonVariants({ variant: "ghost", className: "h-11" })}>
            Ver apartados
          </Link>
        </form>
      )}
    </Dialog>
  );
}
