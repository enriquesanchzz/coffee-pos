"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { withActionErrors } from "@/lib/action-result";
import { pressCashKey } from "@/lib/cash-keypad";
import {
  abonoError,
  dueDateFrom,
  firstPaymentFor,
  LAYAWAY_FIRST_PERCENTS,
  minFirstPayment,
  remainingBalance,
  type LayawayMethod,
} from "@/lib/layaways-shared";
import { layawayWhatsAppHref } from "@/lib/sale-whatsapp";
import { includedTax } from "@/lib/settings-shared";
import { formatLongDate } from "@/lib/time";
import { cn, formatCurrency, pluralize, posAccentClass } from "@/lib/utils";
import { createLayawayAction as createLayawayActionRaw } from "@/actions/layaways";
import type { CustomerOption } from "@/lib/customers";
import { CashKeypad } from "./cash-keypad";
import type { CartLine } from "./cart-store";
import type { LayawayReceipt } from "./receipt-panel";

const createLayaway = withActionErrors(createLayawayActionRaw);

const METHODS: { value: LayawayMethod; label: string }[] = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
];

// Apartar (lib/layaways.ts), en el lugar del cobro: `lines` son solo las
// piezas de Pet Shop de la cuenta; lo demás se queda en ella. Se monta al
// abrir y se coloca igual que checkout-form.tsx.
export function LayawayPanel({
  lines,
  customer,
  employeeId,
  shiftId,
  onCreated,
  onCancel,
  onPendingChange,
}: {
  lines: CartLine[];
  customer: CustomerOption | null;
  employeeId: string;
  shiftId: string;
  onCreated: (receipt: LayawayReceipt, lineIds: string[]) => void;
  onCancel: () => void;
  // Mientras se registra, la cuenta no se toca.
  onPendingChange: (pending: boolean) => void;
}) {
  const settings = useBusinessSettings();
  const [method, setMethod] = useState<LayawayMethod>("EFECTIVO");
  const [amount, setAmount] = useState("");
  // Lo puso un botón de porcentaje: la siguiente cifra empieza de nuevo.
  const [preset, setPreset] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // El teclado físico escribe directo en el anticipo. Enter no aparta: un
  // lector de códigos termina en Enter y no debe registrar nada.
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => amountRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    onPendingChange(isPending);
    return () => onPendingChange(false);
  }, [isPending, onPendingChange]);

  const total = lines.reduce((sum, l) => sum + Math.round(l.unitBasePrice * 100) * l.quantity, 0) / 100;
  const value = Number(amount) || 0;
  const invalid =
    value > 0
      ? abonoError({ amount: value, total, paid: 0, first: true })
      : `El anticipo mínimo es ${formatCurrency(minFirstPayment(total))}`;
  const blocked = customer ? invalid?.replace(/\.$/, "") : "Elige al cliente";
  const days = settings.layawayDays;
  const taxIncluded = includedTax(total, settings);

  function change(next: string, isPreset = false) {
    setAmount(next);
    setPreset(isPreset);
    setError(null);
  }

  function submit() {
    if (blocked || isPending || !customer) return;
    setError(null);
    const items = lines.map((l) => ({
      name: !l.variantName || /^[uú]nica$/i.test(l.variantName.trim()) ? l.productName : `${l.productName} · ${l.variantName}`,
      quantity: l.quantity,
    }));
    startTransition(async () => {
      try {
        const result = await createLayaway({
          employeeId,
          shiftId,
          customerId: customer.id,
          items: lines.map((l) => ({ productVariantId: l.productVariantId, quantity: l.quantity })),
          payment: { method, amount: value, note: method === "TRANSFERENCIA" ? note : undefined },
        });
        onCreated(
          {
            ...result,
            whatsAppHref: layawayWhatsAppHref({
              ...result,
              phone: result.customer.phone,
              businessName: settings.businessName,
              items,
            }),
          },
          lines.map((l) => l.lineId)
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo hacer el apartado.");
      }
    });
  }

  return (
    <>
      <section
        aria-labelledby="layaway-title"
        data-testid="panel-apartar"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-background p-4 md:absolute md:inset-y-0 md:left-0 md:right-[360px] md:z-10 lg:right-[400px] lg:px-6 xl:right-[440px]"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            data-shortcut="cerrar"
            aria-label="Atrás"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="layaway-title" className="text-2xl font-semibold leading-7">
              Apartar
            </h2>
            {customer && <p className="truncate text-sm text-muted-foreground md:hidden">{customer.name}</p>}
          </div>
          <span className="text-3xl font-bold tabular-nums tracking-tight md:hidden">{formatCurrency(total)}</span>
        </div>

        <div role="group" aria-label="Forma de pago del anticipo" className="grid flex-shrink-0 grid-cols-3 gap-2">
          {METHODS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={method === option.value}
              disabled={isPending}
              onClick={() => setMethod(option.value)}
              className={cn(
                "min-h-14 min-w-0 rounded-2xl border px-1 text-sm font-semibold sm:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:min-h-16",
                method === option.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        {/* Celular y tablet vertical: dos tarjetas, atajos, fecha y teclado;
            tablet horizontal: el teclado a la derecha. */}
        <div className="grid flex-shrink-0 grid-cols-2 gap-2.5 lg:min-h-[22rem] lg:flex-1 lg:grid-rows-[auto_auto_minmax(0,1fr)_auto] lg:gap-4">
          <div className="flex h-24 min-w-0 flex-col justify-center rounded-2xl border-2 border-primary bg-card px-4 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 lg:h-28">
            <label htmlFor="layaway-amount" className="text-base text-muted-foreground">
              Anticipo
            </label>
            <div className="flex items-baseline text-3xl font-semibold tabular-nums lg:text-4xl">
              <span aria-hidden="true">$</span>
              {/* inputMode="none": en la tablet basta el teclado de la pantalla. */}
              <input
                id="layaway-amount"
                ref={amountRef}
                inputMode="none"
                autoComplete="off"
                placeholder="0"
                value={amount}
                disabled={isPending}
                onChange={(e) => /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) && change(e.target.value)}
                className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>
          <div className="order-3 col-span-2 flex h-14 gap-2 lg:col-span-1">
            {LAYAWAY_FIRST_PERCENTS.map((percent) => (
              <button
                key={percent}
                type="button"
                disabled={isPending}
                onClick={() => change(firstPaymentFor(total, percent).toFixed(2).replace(/\.00$/, ""), true)}
                className="min-w-0 flex-1 rounded-2xl border border-primary bg-card px-2 text-lg font-semibold tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
              >
                {percent}%
              </button>
            ))}
          </div>
          <div
            role="status"
            className={cn(
              "order-2 flex h-24 min-w-0 flex-col justify-center rounded-2xl px-4 lg:order-4 lg:h-auto lg:min-h-28",
              invalid ? "bg-muted" : "bg-warning-muted"
            )}
          >
            <span className="text-base font-medium lg:text-lg">Saldo pendiente</span>
            <span
              data-testid="saldo-pendiente"
              className="truncate text-3xl font-bold tabular-nums tracking-tight lg:text-4xl xl:text-5xl"
            >
              {formatCurrency(remainingBalance(total, value))}
            </span>
          </div>
          <p className="order-4 col-span-2 rounded-2xl bg-muted px-4 py-2.5 lg:order-5 lg:col-span-1" data-testid="fecha-limite">
            <span className="block text-sm text-muted-foreground">Fecha límite, a {pluralize(days, "día")}</span>
            <span className="text-lg font-semibold">{formatLongDate(dueDateFrom(new Date(), days))}</span>
          </p>
          <CashKeypad
            disabled={isPending}
            onKey={(key) => change(pressCashKey(amount, key, preset))}
            onClear={() => change("")}
            className="order-6 col-span-2 lg:col-span-1 lg:col-start-2 lg:row-span-4 lg:row-start-1"
          />
        </div>
        {method === "TRANSFERENCIA" && (
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={120}
            placeholder="Nota (banco, referencia, etc.)"
            aria-label="Nota de la transferencia"
            className="h-14 flex-shrink-0 rounded-2xl bg-card px-4 text-base"
          />
        )}
      </section>

      <div className="flex max-h-[60%] flex-shrink-0 flex-col gap-2 overflow-y-auto border-t border-border bg-card px-4 pb-4 pt-3 md:border-l">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="hidden items-center justify-between gap-2 md:flex">
          <div>
            <p className="text-lg font-medium leading-6">Total</p>
            {taxIncluded > 0 && (
              <p className="text-sm text-muted-foreground tabular-nums">Incluye IVA {formatCurrency(taxIncluded)}</p>
            )}
          </div>
          <span className="text-4xl font-bold tabular-nums tracking-tight">{formatCurrency(total)}</span>
        </div>
        <Button
          size="lg"
          data-shortcut="cobrar"
          disabled={isPending || Boolean(blocked)}
          onClick={submit}
          className={cn(
            "min-h-16 w-full flex-shrink-0 whitespace-normal rounded-2xl px-3 text-lg font-semibold leading-6 tabular-nums",
            posAccentClass
          )}
        >
          {isPending ? "Apartando…" : (blocked ?? `Apartar con ${formatCurrency(value)}`)}
        </Button>
      </div>
    </>
  );
}
