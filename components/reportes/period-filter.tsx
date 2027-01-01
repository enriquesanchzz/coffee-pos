"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { filterPillClass } from "@/components/layout/module-classes";
import type { ReportPeriod } from "@/lib/report-periods";

// Periodo de un reporte: los de siempre en un toque y "Elegir fechas", que
// abre Desde y Hasta.
export function PeriodFilter({ view, periods, custom, from, to }: { view: string; periods: ReportPeriod[]; custom: boolean; from: string; to: string }) {
  const router = useRouter();
  const range = `${view}|${from}|${to}|${custom}`;
  const [seen, setSeen] = useState(range);
  const [open, setOpen] = useState(custom);
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);
  // Al cambiar de periodo, las fechas siguen a lo que se está viendo.
  if (seen !== range) {
    setSeen(range);
    setOpen(custom);
    setFromValue(from);
    setToValue(to);
  }

  return (
    <>
      <nav aria-label="Periodo" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
        {periods.map((p) => (
          <Link key={p.key} href={p.href} aria-current={p.active ? "page" : undefined} className={filterPillClass(p.active)}>
            {p.label}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="periodo-fechas"
          aria-current={custom ? "page" : undefined}
          onClick={() => setOpen((v) => !v)}
          className={filterPillClass(custom)}
        >
          Elegir fechas
        </button>
      </nav>
      <form
        id="periodo-fechas"
        hidden={!open}
        className={open ? "flex flex-wrap items-end gap-2" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/reportes?${new URLSearchParams({ view, from: fromValue, to: toValue })}`);
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
          <Label htmlFor="from">Desde</Label>
          <Input id="from" type="date" required className="h-12 rounded-2xl bg-card text-base" value={fromValue} onChange={(e) => setFromValue(e.target.value)} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
          <Label htmlFor="to">Hasta</Label>
          <Input id="to" type="date" required className="h-12 rounded-2xl bg-card text-base" value={toValue} onChange={(e) => setToValue(e.target.value)} />
        </div>
        <Button type="submit" className="h-12 rounded-2xl px-5 text-base max-sm:w-full">
          Ver
        </Button>
      </form>
    </>
  );
}
