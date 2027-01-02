"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { filterPillClass } from "@/components/layout/module-classes";
import { Chip } from "@/components/layout/module-screen";
import { SearchField } from "@/components/layout/search-field";
import { useUrlFilters } from "@/components/layout/use-url-filters";
import { DescuentosLayout } from "@/components/promociones/descuentos-layout";
import { Button } from "@/components/ui/button";
import type { DiscountCodeListItem, DiscountCodeStatus } from "@/lib/discounts";
import type { ChipTone } from "@/lib/order-board";
import { matchesSearch } from "@/lib/search";
import { formatShortDateWithYear } from "@/lib/time";
import { DiscountCodeFormDialog } from "./discount-code-form-dialog";

const STATUS: { value: DiscountCodeStatus; filter: string; label: string; tone: ChipTone }[] = [
  { value: "ACTIVO", filter: "Activos", label: "Activo", tone: "ok" },
  { value: "USADO", filter: "Usados", label: "Usado", tone: "plain" },
  { value: "VENCIDO", filter: "Vencidos", label: "Vencido", tone: "alert" },
  { value: "INACTIVO", filter: "Inactivos", label: "Inactivo", tone: "plain" },
];

// Los de clientes se crean solos (bienvenida, cumpleaños, recompensas).
function groupOf(code: DiscountCodeListItem) {
  return code.customerName ? "De clientes" : code.category === "EMPLEADO" ? "De empleados" : "De campaña";
}

export function DiscountCodesWorkspace({ codes, employeeId }: { codes: DiscountCodeListItem[]; employeeId: string }) {
  const router = useRouter();
  const [filters, setFilters] = useUrlFilters({ q: "", estado: "" });
  const [form, setForm] = useState<{ open: boolean; code: DiscountCodeListItem | null }>({ open: false, code: null });

  const query = filters.q.trim();
  const visible = codes.filter((c) => (!filters.estado || c.status === filters.estado) && (!query || matchesSearch(query, c.code, c.customerName)));

  return (
    <DescuentosLayout
      action={
        <Button className="min-h-11" aria-label="+ Nuevo código" onClick={() => setForm({ open: true, code: null })}>
          <span>
            + Nuevo<span className="max-md:hidden"> código</span>
          </span>
        </Button>
      }
      header={
        <>
          <SearchField label="Buscar código" placeholder="Código o cliente" value={filters.q} onChange={(q) => setFilters({ q })} />
          <div role="group" aria-label="Estado del código" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
            {[{ value: "", filter: "Todos" }, ...STATUS].map((s) => (
              <button key={s.value} type="button" aria-pressed={filters.estado === s.value} onClick={() => setFilters({ estado: s.value })} className={filterPillClass(filters.estado === s.value)}>
                {s.filter}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-5 px-4 pb-6 pt-1 md:px-6">
        {["De campaña", "De empleados", "De clientes"].map((title) => {
          const rows = visible.filter((c) => groupOf(c) === title);
          if (rows.length === 0) return null;
          return (
            <section key={title} aria-label={title}>
              <h2 className="px-1 pb-2 text-base font-semibold">{title}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
                {rows.map((code) => (
                  <li key={code.id}>
                    <CodeRow code={code} onOpen={() => setForm({ open: true, code })} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {visible.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-base">
            <p>{codes.length === 0 ? "Aún no hay códigos. Los de bienvenida se crean solos al registrar un cliente." : "Ningún código coincide."}</p>
            {codes.length > 0 && (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setFilters({ q: "", estado: "" })}>
                Quitar filtros
              </Button>
            )}
          </div>
        )}
      </div>

      <DiscountCodeFormDialog
        open={form.open}
        discountCode={form.code}
        employeeId={employeeId}
        onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
        onSaved={() => router.refresh()}
      />
    </DescuentosLayout>
  );
}

function CodeRow({ code, onOpen }: { code: DiscountCodeListItem; onOpen: () => void }) {
  const status = STATUS.find((s) => s.value === code.status)!;
  const expires = code.expiresAt ? `${code.status === "VENCIDO" ? "Venció" : "Vence"} ${formatShortDateWithYear(code.expiresAt)}` : code.customerName ? null : "Sin fecha";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    >
      <span className="min-w-0 flex-1">
        <span className="block break-all text-base font-semibold leading-6">{code.code}</span>
        <span className="block break-words text-sm text-muted-foreground">{[code.customerName, code.category === "CLIENTE_ESPECIFICO" && !code.customerId ? "Falta elegir de qué cliente es" : null, code.detail, expires].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex flex-shrink-0 items-center gap-3 max-md:flex-col max-md:items-end max-md:gap-1">
        <Chip tone={status.tone}>{status.label}</Chip>
        <span className="text-base font-semibold tabular-nums md:min-w-16 md:text-right">{code.amount}</span>
      </span>
    </button>
  );
}
