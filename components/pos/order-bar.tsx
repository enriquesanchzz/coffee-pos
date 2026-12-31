"use client";

import type { SaleOrderType } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useCartStore } from "./cart-store";
import { CustomerPicker } from "./customer-picker";
import { useOrderCustomerStore } from "./order-customer-store";

// "Mesa" = CONSUMO_LOCAL (el valor del enum no cambió, solo la etiqueta).
const ORDER_TYPES: { value: SaleOrderType; label: string; ariaLabel?: string }[] = [
  { value: "CONSUMO_LOCAL", label: "Mesa" },
  { value: "PARA_LLEVAR", label: "Llevar", ariaLabel: "Para llevar" },
  { value: "DOMICILIO", label: "Domicilio", ariaLabel: "A domicilio" },
];

// Datos de la orden, arriba de la cuenta: tipo, mesa / a nombre de quién y
// cliente. Se monta una sola copia: los campos tienen id fijo
// (#table-number, #customer).
export function OrderBar({
  employeeId,
  allergenSuggestions,
}: {
  employeeId: string;
  allergenSuggestions: string[];
}) {
  const orderType = useCartStore((s) => s.orderType);
  const setOrderType = useCartStore((s) => s.setOrderType);
  const tableNumber = useCartStore((s) => s.tableNumber);
  const setTableNumber = useCartStore((s) => s.setTableNumber);
  const activeTabId = useCartStore((s) => s.activeTabId);
  const {
    selectedCustomer,
    setSelectedCustomer,
    domicilioAddress,
    setDomicilioAddress,
    domicilioOrigen,
    setDomicilioOrigen,
    setDomicilioError,
  } = useOrderCustomerStore();
  const isTable = orderType === "CONSUMO_LOCAL";
  // Fuera de Mesa, el nombre solo hace falta si no hay cliente elegido: con
  // cliente (y A domicilio siempre lo exige) la referencia del pedido es su
  // nombre — ver handleLeaveOpen en cart-panel.tsx.
  const showTableField = isTable || (orderType === "PARA_LLEVAR" && !selectedCustomer);

  return (
    <div className="flex flex-col gap-2" data-testid="barra-orden">
      <div role="group" aria-label="Tipo de orden" className="grid grid-cols-3 gap-1 rounded-2xl bg-secondary p-1">
        {ORDER_TYPES.map(({ value, label, ariaLabel }) => (
          <button
            key={value}
            type="button"
            aria-pressed={orderType === value}
            aria-label={ariaLabel}
            onClick={() => {
              setOrderType(value);
              setDomicilioError(null);
            }}
            className={cn(
              "h-11 rounded-xl text-base font-semibold transition-colors motion-reduce:transition-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
              orderType === value ? "bg-primary text-primary-foreground" : "text-secondary-foreground hover:bg-card/50"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Mesa/nombre y cliente en una fila; lo que necesita más espacio
          (datos del cliente, domicilio, cliente nuevo) baja a su propia
          línea al final (order-last en CustomerPicker). */}
      <div className="flex flex-wrap items-center gap-2">
        {showTableField && (
          <div className={cn("shrink-0", isTable ? "w-20" : "w-28")}>
            <Label htmlFor="table-number" className="sr-only">
              {isTable ? "Número de mesa" : "¿A nombre de quién?"}
            </Label>
            <Input
              id="table-number"
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder={isTable ? "Mesa" : "Nombre"}
              className="h-11"
              disabled={Boolean(activeTabId)}
            />
          </div>
        )}
        <CustomerPicker
          employeeId={employeeId}
          orderType={orderType}
          selectedCustomer={selectedCustomer}
          onSelectCustomer={setSelectedCustomer}
          domicilioAddress={domicilioAddress}
          onDomicilioAddressChange={setDomicilioAddress}
          domicilioOrigen={domicilioOrigen}
          onDomicilioOrigenChange={setDomicilioOrigen}
          allergenSuggestions={allergenSuggestions}
        />
      </div>
    </div>
  );
}
