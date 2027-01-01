"use client";

import { useEffect, useState, useTransition } from "react";
import type { CashMovementType, ExpenseCategory } from "@prisma/client";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { primaryActionClass } from "@/components/layout/module-classes";
import { CashKeypad } from "@/components/pos/cash-keypad";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from "@/lib/expense-shared";
import { pressCashKey } from "@/lib/cash-keypad";
import { formatCurrency } from "@/lib/utils";
import { createCashMovement as createCashMovementAction } from "@/actions/cash";
import { withActionErrors } from "@/lib/action-result";
import { AmountField } from "./amount-field";
import { ChoiceButtons } from "./choice-buttons";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createCashMovement = withActionErrors(createCashMovementAction);

const movementTypes = [
  { value: "RETIRO", label: "Retiro" },
  { value: "INGRESO", label: "Ingreso" },
] as const satisfies readonly { value: CashMovementType; label: string }[];

export function CashMovementDialog({
  open,
  onOpenChange,
  shiftId,
  employeeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shiftId: string;
  employeeId: string;
}) {
  const [type, setType] = useState<CashMovementType>("RETIRO");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [isExpense, setIsExpense] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>("OPERACION");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  useEffect(() => {
    if (!open) return;
    setType("RETIRO");
    setAmount("");
    setReason("");
    setIsExpense(false);
    setExpenseCategory("OPERACION");
    setError(null);
  }, [open]);

  const value = Number(amount) || 0;
  const blocked = value <= 0 ? "Escribe el monto" : !reason.trim() ? "Escribe el motivo" : null;

  function handleConfirm() {
    if (blocked || isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        await createCashMovement({
          shiftId,
          employeeId,
          type,
          amount: value,
          reason,
          expenseCategory: type === "RETIRO" && isExpense ? expenseCategory : undefined,
        });
        onOpenChange(false);
        notify(type === "RETIRO" ? "Retiro registrado." : "Ingreso registrado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar el movimiento.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Movimiento de caja" placement="page">
      <div className="grid flex-1 grid-rows-[auto_1fr] gap-3 md:grid-cols-2 md:grid-rows-1 md:gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <ChoiceButtons label="Tipo de movimiento" options={movementTypes} value={type} onChange={setType} disabled={isPending} />
          <AmountField id="amount" label="Monto" value={amount} onChange={setAmount} disabled={isPending} />
          <div className="flex flex-col gap-1">
            <Label htmlFor="reason" className="text-base">
              Motivo
            </Label>
            <Input
              id="reason"
              placeholder="Ej. compra de hielo"
              value={reason}
              disabled={isPending}
              onChange={(e) => setReason(e.target.value)}
              className="h-12 rounded-2xl bg-card px-4 text-base"
            />
          </div>
          {type === "RETIRO" && (
            <div className="flex flex-col gap-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base font-medium">
                <input
                  type="checkbox"
                  className="!h-7 !w-7 flex-shrink-0"
                  checked={isExpense}
                  disabled={isPending}
                  onChange={(e) => setIsExpense(e.target.checked)}
                />
                Es un gasto del negocio
              </label>
              {isExpense ? (
                <Select
                  id="expense-category"
                  aria-label="Categoría del gasto"
                  value={expenseCategory}
                  disabled={isPending}
                  onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                  className="h-12 rounded-2xl bg-card px-4 text-base"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {EXPENSE_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              ) : (
                <p className="hidden text-sm text-muted-foreground md:block">
                  Cuenta en Compras → Gastos. Si el dinero solo se guarda o se deposita, déjalo sin marcar.
                </p>
              )}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <CashKeypad
            disabled={isPending}
            onKey={(key) => setAmount((current) => pressCashKey(current, key))}
            extra={{ label: ".", ariaLabel: "Punto decimal", onPress: () => setAmount((current) => pressCashKey(current, ".")) }}
            className="flex-1 auto-rows-fr"
          />
          {error && <Alert variant="error">{error}</Alert>}
          <Button onClick={handleConfirm} disabled={isPending || blocked !== null} className={primaryActionClass}>
            {isPending ? "Registrando…" : (blocked ?? `Registrar ${type === "RETIRO" ? "retiro" : "ingreso"} de ${formatCurrency(value)}`)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
