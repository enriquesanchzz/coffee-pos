"use client";

import { useEffect, useState, useTransition } from "react";
import type { DiscountType, DiscountCodeCategory } from "@prisma/client";
import type { DiscountCodeListItem } from "@/lib/discounts";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createDiscountCode as createDiscountCodeAction, updateDiscountCode as updateDiscountCodeAction } from "@/actions/discounts";
import { CodeCustomerPicker, type CodeCustomer } from "./code-customer-picker";
import { discountTypeLabels, discountCategoryLabels } from "./enum-labels";
import { withActionErrors } from "@/lib/action-result";
import { zonedDateKey } from "@/lib/time";
import { useToast } from "@/components/ui/toast";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createDiscountCode = withActionErrors(createDiscountCodeAction);
const updateDiscountCode = withActionErrors(updateDiscountCodeAction);

const ownerOf = (code: DiscountCodeListItem | null): CodeCustomer | null =>
  code?.customerId ? { id: code.customerId, name: code.customerName ?? "Cliente" } : null;

// Crea o edita un código de descuento — mismo diálogo para ambos casos,
// mismo patrón que IngredientFormDialog (Inventario): montado de forma
// permanente en el workspace, `open`/`discountCode` cambian por prop, así
// que hay que resincronizar los campos con un efecto cuando `open` pasa a
// true (un useState inicial no se reevalúa en cada apertura).
export function DiscountCodeFormDialog({
  open,
  discountCode,
  employeeId,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  discountCode: DiscountCodeListItem | null;
  employeeId: string;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(discountCode);
  const locked = Boolean(discountCode?.lock);
  const [code, setCode] = useState(discountCode?.code ?? "");
  const [type, setType] = useState<DiscountType>((discountCode?.type as DiscountType) ?? "PORCENTAJE");
  const [value, setValue] = useState(discountCode ? String(discountCode.value) : "10");
  const [category, setCategory] = useState<DiscountCodeCategory | "">(discountCode?.category ?? "");
  const [customer, setCustomer] = useState<CodeCustomer | null>(ownerOf(discountCode));
  const [expiresAt, setExpiresAt] = useState(
    discountCode?.expiresAt ? zonedDateKey(discountCode.expiresAt) : ""
  );
  const [isActive, setIsActive] = useState(discountCode?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  useEffect(() => {
    if (!open) return;
    setCode(discountCode?.code ?? "");
    setType((discountCode?.type as DiscountType) ?? "PORCENTAJE");
    setValue(discountCode ? String(discountCode.value) : "10");
    setCategory(discountCode?.category ?? "");
    setCustomer(ownerOf(discountCode));
    setExpiresAt(discountCode?.expiresAt ? zonedDateKey(discountCode.expiresAt) : "");
    setIsActive(discountCode?.isActive ?? true);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, discountCode]);

  const forCustomer = category === "CLIENTE_ESPECIFICO";

  function handleSave() {
    setError(null);
    if (forCustomer && !customer && !locked) {
      setError("Elige de qué cliente es el código.");
      document.getElementById("discount-customer")?.focus();
      return;
    }
    startTransition(async () => {
      try {
        if (isEdit && discountCode) {
          await updateDiscountCode({
            employeeId,
            discountCodeId: discountCode.id,
            code,
            type,
            value: Number(value) || 0,
            expiresAt: expiresAt || undefined,
            category: category || null,
            customerId: forCustomer ? customer?.id : undefined,
            isActive,
          });
        } else {
          await createDiscountCode({
            employeeId,
            code,
            type,
            value: Number(value) || 0,
            expiresAt: expiresAt || undefined,
            category: category || null,
            customerId: forCustomer ? customer?.id : undefined,
          });
        }
        onSaved();
        onOpenChange(false);
        notify(isEdit ? "Código actualizado." : "Código creado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el código.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={isEdit ? "Editar código" : "Nuevo código"}>
      <div className="flex flex-col gap-4">
        {discountCode?.lock && (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
            <span className="font-medium">{discountCode.loyaltyLabel}</span>
            <span className="block text-muted-foreground">
              {discountCode.lock === "NIVEL"
                ? "Lo maneja el nivel del cliente: se cambia en Clientes → Lealtad."
                : "Recompensa de lealtad: solo se puede cambiar su vencimiento o desactivarla."}
            </span>
          </p>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="discount-code">Código</Label>
          <Input id="discount-code" disabled={locked} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ej. VERANO10" />
        </div>

        <div className="flex gap-4">
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="discount-type">Tipo</Label>
            <Select id="discount-type" disabled={locked} value={type} onChange={(e) => setType(e.target.value as DiscountType)}>
              {Object.entries(discountTypeLabels).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex w-28 flex-col gap-1">
            <Label htmlFor="discount-value">Valor</Label>
            <Input
              id="discount-value"
              disabled={locked}
              type="number"
              min="0"
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="discount-category">Categoría</Label>
          <Select
            id="discount-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as DiscountCodeCategory | "")}
          >
            <option value="">Sin categoría</option>
            {Object.entries(discountCategoryLabels).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        {(forCustomer || (locked && customer)) && (
          <CodeCustomerPicker employeeId={employeeId} value={customer} onChange={setCustomer} disabled={locked} />
        )}

        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="discount-expires">Expira (opcional)</Label>
          {/* En iPhone el campo de fecha se sale del diálogo si no se le quita su ancho propio. */}
          <Input id="discount-expires" type="date" className="min-w-0 max-w-full appearance-none" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </div>

        {isEdit && (
          <label className="flex min-h-11 items-center gap-3 text-base">
            <input type="checkbox" className="!h-5 !w-5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Activo
          </label>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <Button className="min-h-11" onClick={handleSave} disabled={isPending || discountCode?.lock === "NIVEL"}>
          {isPending ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear código"}
        </Button>
      </div>
    </Dialog>
  );
}
