"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { filterPillClass } from "@/components/layout/module-classes";
import { UrlSearch } from "@/components/layout/routed-split";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ORDER_TYPE_LABELS } from "@/lib/sale-labels";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { cn } from "@/lib/utils";

type Key = "q" | "status" | "method" | "employee" | "orderType" | "from" | "to";

const STATUS: [string, string][] = [
  ["", "Todas"],
  ["COMPLETADA", "Cobradas"],
  ["CANCELADA", "Canceladas"],
  ["ABIERTA", "En espera"],
];
const METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "VALE"] as const;

// Filtros de Ventas: viven en la dirección y se aplican al tocarlos.
export function SaleFilters({
  filtersQuery,
  values,
  employees,
  exportHref,
}: {
  filtersQuery: string;
  values: Record<Key, string>;
  employees: { id: string; name: string }[];
  exportHref: string;
}) {
  const router = useRouter();
  const params = new URLSearchParams(filtersQuery);
  const hidden = (["method", "employee", "orderType", "from", "to"] as const).filter((key) => params.has(key)).length;
  const [more, setMore] = useState(hidden > 0);
  // Al quitar los filtros los campos se vuelven a montar con sus valores.
  const [resets, setResets] = useState(0);

  function hrefWith(changes: Partial<Record<Key, string>>) {
    const next = new URLSearchParams(filtersQuery);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next.size ? `/ventas?${next}` : "/ventas";
  }
  const setFilter = (changes: Partial<Record<Key, string>>) => router.replace(hrefWith(changes), { scroll: false });

  const choice = (id: string, label: string, key: Key, all: string, options: [string, string][]) => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} defaultValue={values[key]} onChange={(e) => setFilter({ [key]: e.target.value })}>
        <option value="">{all}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
  const date = (id: string, label: string, key: "from" | "to") => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        defaultValue={values[key]}
        // Mientras se teclea el año pasa por 0002, 0020…
        onChange={(e) => (e.target.value === "" || e.target.value >= "2000") && setFilter({ [key]: e.target.value })}
      />
    </div>
  );

  return (
    <>
      <UrlSearch label="Buscar ventas" placeholder="Folio o cliente" value={values.q} baseHref={hrefWith({ q: "" })} />
      <div role="group" aria-label="Filtros" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
        {STATUS.map(([value, label]) => (
          <button key={label} type="button" aria-pressed={values.status === value} onClick={() => setFilter({ status: value })} className={filterPillClass(values.status === value)}>
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={more}
          aria-controls="ventas-mas-filtros"
          onClick={() => setMore((v) => !v)}
          className={cn(filterPillClass(false), hidden > 0 && "border-primary dark:border-foreground")}
        >
          Más filtros{hidden > 0 ? ` · ${hidden}` : ""}
        </button>
      </div>
      {more && (
        <div key={resets} id="ventas-mas-filtros" className="grid grid-cols-2 gap-3 rounded-2xl bg-card p-4 lg:grid-cols-3">
          {date("v-from", "Desde", "from")}
          {date("v-to", "Hasta", "to")}
          {choice("v-method", "Forma de pago", "method", "Todas", METHODS.map((m) => [m, PAYMENT_METHOD_LABELS[m]]))}
          {choice("v-employee", "Atendió", "employee", "Todos", employees.map((e) => [e.id, e.name]))}
          {choice("v-type", "Tipo", "orderType", "Todos", Object.entries(ORDER_TYPE_LABELS))}
          <div className="col-span-full flex flex-wrap gap-2">
            {params.size > 0 && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  setResets((n) => n + 1);
                  router.replace("/ventas", { scroll: false });
                }}
              >
                Quitar filtros
              </Button>
            )}
            <a href={exportHref} download className={buttonVariants({ variant: "outline", className: "min-h-11 md:hidden" })}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Exportar CSV
            </a>
          </div>
        </div>
      )}
    </>
  );
}
