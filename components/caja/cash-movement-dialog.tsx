"use client";

import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { CashMovementType, ExpenseCategory } from "@prisma/client";
import { Select } from "@/components/ui/select";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from "@/lib/expense-shared";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCashMovement as createCashMovementAction } from "@/actions/cash";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createCashMovement = withActionErrors(createCashMovementAction);

const movementTypes: { value: CashMovementType; label: string }[] = [
  { value: "RETIRO", label: "Retiro" },
  { value: "INGRESO", label: "Ingreso" },
];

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
  const [amount, setAmount] = useState("0");
  const [reason, setReason] = useState("");
  const [isExpense, setIsExpense] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>("OPERACION");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      try {
        await createCashMovement({
          shiftId,
          employeeId,
          type,
          amount: Number(amount) || 0,
          reason,
          expenseCategory: type === "RETIRO" && isExpense ? expenseCategory : undefined,
        });
        setAmount("0");
        setReason("");
        setIsExpense(false);
        onOpenChange(false);
        notify(type === "RETIRO" ? "Retiro registrado." : "Ingreso registrado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar el movimiento.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Movimiento de caja">
      <div className="flex flex-col gap-4">
        <SegmentedControl label="Tipo de movimiento" options={movementTypes} value={type} onChange={setType} className="flex-nowrap" />

        <div className="flex flex-col gap-1">
          <Label htmlFor="amount">Monto</Label>
          <Input
            id="amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="reason">Motivo</Label>
          <Input
            id="reason"
            placeholder="ej. compra de hielo"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {type === "RETIRO" && (
          <div className="flex flex-col gap-2">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={isExpense}
                onChange={(e) => setIsExpense(e.target.checked)}
              />
              <span>
                Es un gasto del negocio
                <span className="block text-xs text-muted-foreground">
                  Hielo, garrafón, limpieza… cuenta en Compras → Gastos. Déjalo sin marcar si el dinero solo se guarda o se deposita.
                </span>
              </span>
            </label>
            {isExpense && (
              <div className="flex flex-col gap-1">
                <Label htmlFor="expense-category">Categoría del gasto</Label>
                <Select
                  id="expense-category"
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {EXPENSE_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        <Button onClick={handleConfirm} disabled={isPending}>
          {isPending ? "Registrando…" : "Registrar movimiento"}
        </Button>
      </div>
    </Dialog>
  );
}
