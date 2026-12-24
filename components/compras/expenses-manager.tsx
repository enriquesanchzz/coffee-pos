"use client";

import { useState, useTransition } from "react";
import type { BusinessUnit, ExpenseCategory, PaymentMethod } from "@prisma/client";
import type { ExpenseRow, ExpenseTotals } from "@/lib/expenses";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from "@/lib/expense-shared";
import { BUSINESS_UNIT_LABELS, BUSINESS_UNITS } from "@/lib/business-unit";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency, pluralize } from "@/lib/utils";
import {
  copyFixedExpenses as copyFixedExpensesAction,
  createExpense as createExpenseAction,
  removeExpense as removeExpenseAction,
  updateExpense as updateExpenseAction,
} from "@/actions/expenses";

const createExpense = withActionErrors(createExpenseAction);
const updateExpense = withActionErrors(updateExpenseAction);
const removeExpense = withActionErrors(removeExpenseAction);
const copyFixedExpenses = withActionErrors(copyFixedExpensesAction);

const METHODS: PaymentMethod[] = ["TRANSFERENCIA", "TARJETA", "EFECTIVO"];

type Draft = {
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  paymentMethod: PaymentMethod;
  businessUnit: BusinessUnit | "";
  isFixed: boolean;
  fromCashRegister: boolean;
};

function emptyDraft(defaultDate: string): Draft {
  return {
    date: defaultDate,
    category: "RENTA",
    description: "",
    amount: "",
    paymentMethod: "TRANSFERENCIA",
    businessUnit: "",
    isFixed: false,
    fromCashRegister: false,
  };
}

function formatDay(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function ExpensesManager({
  employeeId,
  month,
  monthLabel,
  previousMonthLabel,
  defaultDate,
  today,
  hasOpenShift,
  rows,
  totals,
}: {
  employeeId: string;
  month: string;
  monthLabel: string;
  previousMonthLabel: string;
  defaultDate: string;
  today: string;
  hasOpenShift: boolean;
  rows: ExpenseRow[];
  totals: ExpenseTotals;
}) {
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(defaultDate));
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [toRemove, setToRemove] = useState<ExpenseRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  function startEdit(row: ExpenseRow) {
    setError(null);
    setEditing(row);
    setDraft({
      date: row.date,
      category: row.category,
      description: row.description,
      amount: String(row.amount),
      paymentMethod: row.paymentMethod,
      businessUnit: row.businessUnit ?? "",
      isFixed: row.isFixed,
      fromCashRegister: row.fromCashRegister,
    });
  }

  function reset() {
    setEditing(null);
    setDraft(emptyDraft(defaultDate));
  }

  function handleSubmit() {
    setError(null);
    const payload = {
      employeeId,
      date: draft.date,
      category: draft.category,
      description: draft.description,
      amount: Number(draft.amount) || 0,
      paymentMethod: draft.paymentMethod,
      businessUnit: draft.businessUnit === "" ? null : draft.businessUnit,
      isFixed: draft.isFixed,
    };
    startTransition(async () => {
      try {
        if (editing) {
          await updateExpense({ ...payload, expenseId: editing.id });
          notify("Gasto actualizado.");
        } else {
          await createExpense({ ...payload, fromCashRegister: draft.fromCashRegister });
          notify(draft.fromCashRegister ? "Gasto registrado y retirado de la caja." : "Gasto registrado.");
        }
        reset();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el gasto.");
      }
    });
  }

  function handleRemove(row: ExpenseRow) {
    setToRemove(null);
    startTransition(async () => {
      try {
        await removeExpense({ employeeId, expenseId: row.id });
        if (editing?.id === row.id) reset();
        notify("Gasto quitado (queda 30 días en la papelera).");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo quitar el gasto.");
      }
    });
  }

  function handleCopy() {
    setError(null);
    startTransition(async () => {
      try {
        const { created, found } = await copyFixedExpenses({ employeeId, month });
        notify(
          found === 0
            ? `${previousMonthLabel} no tiene gastos fijos que copiar.`
            : created === 0
              ? `Los gastos fijos de ${previousMonthLabel} ya estaban copiados.`
              : `${pluralize(created, "gasto fijo copiado", "gastos fijos copiados")}.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron copiar los gastos fijos.");
      }
    });
  }

  const lockedByCash = editing?.fromCashRegister ?? false;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle as="h3">{editing ? "Editar gasto" : "Registrar gasto"}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-description">Descripción</Label>
              <Input
                id="expense-description"
                placeholder="ej. Renta del local"
                maxLength={200}
                value={draft.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-category">Categoría</Label>
              <Select
                id="expense-category"
                value={draft.category}
                onChange={(e) => set("category", e.target.value as ExpenseCategory)}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-amount">Monto</Label>
              <Input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                disabled={lockedByCash}
                value={draft.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-date">Fecha</Label>
              <Input
                id="expense-date"
                type="date"
                disabled={lockedByCash || draft.fromCashRegister}
                value={draft.date}
                onChange={(e) => set("date", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-method">Se pagó con</Label>
              <Select
                id="expense-method"
                disabled={lockedByCash || draft.fromCashRegister}
                value={draft.paymentMethod}
                onChange={(e) => set("paymentMethod", e.target.value as PaymentMethod)}
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="expense-unit">Negocio</Label>
              <Select
                id="expense-unit"
                value={draft.businessUnit}
                onChange={(e) => set("businessUnit", e.target.value as BusinessUnit | "")}
              >
                <option value="">Los dos (compartido)</option>
                {BUSINESS_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {BUSINESS_UNIT_LABELS[u]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4"
              checked={draft.isFixed}
              onChange={(e) => set("isFixed", e.target.checked)}
            />
            <span>
              Gasto fijo de cada mes
              <span className="block text-xs text-muted-foreground">Renta, sueldos, internet… se copian al mes siguiente con un botón.</span>
            </span>
          </label>

          {!editing && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={draft.fromCashRegister}
                disabled={!hasOpenShift}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    fromCashRegister: e.target.checked,
                    ...(e.target.checked ? { paymentMethod: "EFECTIVO" as const, date: today } : {}),
                  }))
                }
              />
              <span>
                Sale de la caja
                <span className="block text-xs text-muted-foreground">
                  {hasOpenShift
                    ? "Se registra como retiro del turno abierto, para que el corte cuadre."
                    : "No hay turno de caja abierto."}
                </span>
              </span>
            </label>
          )}
          {lockedByCash && (
            <p className="text-xs text-muted-foreground">
              Salió de la caja: el monto, la fecha y la forma de pago ya están en el corte.
            </p>
          )}

          {error && <Alert variant="error">{error}</Alert>}

          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSubmit} disabled={isPending}>
              {isPending ? "Guardando…" : editing ? "Guardar cambios" : "Registrar gasto"}
            </Button>
            {editing && (
              <Button variant="outline" onClick={reset} disabled={isPending}>
                Cancelar
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card data-testid="gastos-mes">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle as="h3">
            Gastos de {monthLabel}: <span data-testid="gastos-total">{formatCurrency(totals.total)}</span>
          </CardTitle>
          <Button variant="outline" size="sm" onClick={handleCopy} disabled={isPending}>
            Copiar gastos fijos de {previousMonthLabel}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin gastos registrados en {monthLabel}.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                {totals.byCategory.map((c) => (
                  <span key={c.category} className="rounded-md bg-muted px-2 py-1">
                    {EXPENSE_CATEGORY_LABELS[c.category]}: {formatCurrency(c.total)}
                  </span>
                ))}
              </div>
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {row.description}
                        {row.isFixed && <Badge variant="outline" className="text-[10px]">fijo</Badge>}
                        {row.fromCashRegister && <Badge variant="outline" className="text-[10px]">de la caja</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDay(row.date)} · {EXPENSE_CATEGORY_LABELS[row.category]} · {PAYMENT_METHOD_LABELS[row.paymentMethod]}
                        {row.businessUnit && ` · ${BUSINESS_UNIT_LABELS[row.businessUnit]}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums">{formatCurrency(row.amount)}</span>
                      <Button variant="outline" size="sm" onClick={() => startEdit(row)} aria-label={`Editar ${row.description}`}>
                        Editar
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setToRemove(row)} aria-label={`Quitar ${row.description}`}>
                        Quitar
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={toRemove !== null}
        title="Quitar gasto"
        message={
          toRemove?.fromCashRegister
            ? "Deja de contar como gasto. El retiro se queda en el corte de caja porque el dinero sí salió."
            : `¿Quitar “${toRemove?.description ?? ""}”?`
        }
        confirmLabel="Quitar"
        destructive
        onConfirm={() => toRemove && handleRemove(toRemove)}
        onCancel={() => setToRemove(null)}
      />
    </div>
  );
}
