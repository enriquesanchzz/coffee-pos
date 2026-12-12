"use client";

import type { SaleOrderType } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { useCartStore } from "./cart-store";
import { CustomerPicker } from "./customer-picker";
import { useOrderCustomerStore } from "./order-customer-store";

// "Mesa" = CONSUMO_LOCAL (el valor del enum no cambió, solo la etiqueta).
const orderTypes: { value: SaleOrderType; label: string }[] = [
  { value: "CONSUMO_LOCAL", label: "Mesa" },
  { value: "PARA_LLEVAR", label: "Para llevar" },
  { value: "DOMICILIO", label: "A domicilio" },
];
// En la barra (una sola fila) las etiquetas van cortas; el nombre accesible
// sigue siendo el completo.
const barOrderTypes = [
  { value: "CONSUMO_LOCAL" as const, label: "Mesa" },
  { value: "PARA_LLEVAR" as const, label: "Llevar", ariaLabel: "Para llevar" },
  { value: "DOMICILIO" as const, label: "Domicilio", ariaLabel: "A domicilio" },
];

// Datos de la orden: tipo, mesa / a nombre de quién y cliente. En tablet y
// escritorio va arriba del catálogo (variant "bar") para que la columna de
// la cuenta quede para los productos; en celular, dentro de la hoja de la
// cuenta (variant "panel"). Se monta UNA sola copia a la vez (ver
// useIsTabletUp): los campos tienen id fijo (#table-number, #customer).
export function OrderBar({
  variant,
  employeeId,
  allergenSuggestions,
  actions,
}: {
  variant: "bar" | "panel";
  // Botones de caja (Cuentas en espera, Retiro/ingreso, Apertura): en la
  // barra van a la derecha de la primera fila.
  actions?: React.ReactNode;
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
  } = useOrderCustomerStore();
  const isBar = variant === "bar";
  const tableLabel = orderType === "CONSUMO_LOCAL" ? "Número de mesa" : "¿A nombre de quién?";
  // Fuera de Mesa, el nombre solo hace falta si no hay cliente elegido: con
  // cliente (y A domicilio siempre lo exige) la referencia del pedido es su
  // nombre — ver handleLeaveOpen en cart-panel.tsx.
  const showTableField = orderType === "CONSUMO_LOCAL" || (orderType === "PARA_LLEVAR" && !selectedCustomer);

  const orderTypeControl = (
    <SegmentedControl
      label="Tipo de orden"
      options={isBar ? barOrderTypes : orderTypes}
      value={orderType}
      onChange={setOrderType}
      // En la barra, cada opción a su ancho y en una línea ("Para llevar"
      // no se parte).
      className={cn("flex-nowrap", isBar && "gap-1.5 [&>button]:flex-none [&>button]:whitespace-nowrap [&>button]:px-3")}
    />
  );
  const tableField = (
    <div className={cn("flex flex-col gap-1", isBar && "w-28 shrink-0")}>
      <Label htmlFor="table-number" className={cn(isBar && "sr-only")}>
        {tableLabel}
      </Label>
      <Input
        id="table-number"
        value={tableNumber}
        onChange={(e) => setTableNumber(e.target.value)}
        // En la barra el campo es angosto: ejemplo corto (la etiqueta
        // accesible sigue siendo la completa).
        placeholder={
          orderType === "CONSUMO_LOCAL" ? (isBar ? "Mesa" : "Número de mesa") : isBar ? "Nombre" : "¿A nombre de quién?"
        }
        className={isBar ? "h-11" : "h-9"}
        disabled={Boolean(activeTabId)}
      />
    </div>
  );
  const customerPicker = (
    <CustomerPicker
      compact={isBar}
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
  );

  if (!isBar) {
    return (
      <div className="flex flex-col gap-3">
        {orderTypeControl}
        {showTableField && tableField}
        {customerPicker}
      </div>
    );
  }

  // Barra: UNA fila — tipo de orden, mesa/nombre, cliente (chip) y botones
  // de caja a la derecha. Lo que necesita más espacio (datos del cliente,
  // domicilio, cliente nuevo) baja a su propia línea al final (order-last).
  return (
    <div className="flex w-full flex-wrap items-center gap-2" data-testid="barra-orden">
      {orderTypeControl}
      {showTableField && tableField}
      {customerPicker}
      {actions && <div className="ml-auto flex flex-nowrap items-center justify-end gap-1.5">{actions}</div>}
    </div>
  );
}
