"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { cancelFlashSaleAction, createFlashSaleAction } from "@/actions/flash-sales";
import { withActionErrors } from "@/lib/action-result";
import { matchesSearch } from "@/lib/search";
import { formatCurrency } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import {
  FLASH_STATE_LABELS,
  MAX_FLASH_PERCENT,
  MIN_FLASH_PERCENT,
  flashPrice,
  type FlashSaleState,
} from "@/lib/flash-sales-shared";

const create = withActionErrors(createFlashSaleAction);
const cancel = withActionErrors(cancelFlashSaleAction);

type ProductOption = { id: string; name: string; minPrice: number };
export type FlashSaleView = {
  id: string;
  name: string;
  percent: number;
  startsAt: string;
  endsAt: string;
  unitLimit: number | null;
  state: FlashSaleState;
  products: { id: string; name: string; sold: number; remaining: number | null }[];
  orders: number;
  units: number;
  revenue: number;
  discountGiven: number;
};

// Valor para <input type="datetime-local"> en la hora del navegador.
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const STATE_BADGE: Record<FlashSaleState, "success" | "warning" | "outline" | "secondary"> = {
  activa: "success",
  programada: "warning",
  terminada: "outline",
  cancelada: "secondary",
};

// Oferta nueva: nombre, %, de cuándo a cuándo, tope opcional y productos.
export function FlashSaleForm({ products }: { products: ProductOption[] }) {
  const router = useRouter();
  const notify = useToast();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [percent, setPercent] = useState("20");
  const [startsAt, setStartsAt] = useState(() => localInput(new Date()));
  const [endsAt, setEndsAt] = useState(() => localInput(new Date(Date.now() + 24 * 3600000)));
  const [unitLimit, setUnitLimit] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const pct = Number(percent);
  const shown = useMemo(
    () => (query.trim() ? products.filter((p) => matchesSearch(query, p.name)) : products).slice(0, 60),
    [products, query]
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    startTransition(async () => {
      try {
        await create({
          name,
          discountPercent: pct,
          startsAt: Number.isNaN(start.getTime()) ? "" : start.toISOString(),
          endsAt: Number.isNaN(end.getTime()) ? "" : end.toISOString(),
          unitLimit: unitLimit.trim() ? Number(unitLimit) : null,
          productIds: [...selected],
        });
        notify(`Oferta "${name.trim()}" creada.`);
        setName("");
        setSelected(new Set());
        setUnitLimit("");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo crear la oferta.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid="oferta-form" noValidate>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Nombre (se ve en la tienda)
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ej. Fin de semana peludo" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Descuento (%)
          <Input
            type="number"
            inputMode="numeric"
            min={MIN_FLASH_PERCENT}
            max={MAX_FLASH_PERCENT}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Empieza
          <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Termina
          <Input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
          Piezas en oferta por producto (opcional)
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            value={unitLimit}
            onChange={(e) => setUnitLimit(e.target.value)}
            placeholder="Sin tope: hasta agotar existencias"
            className="sm:max-w-xs"
          />
          <span className="text-xs font-normal text-muted-foreground">
            Al pedirse esas piezas, el producto vuelve a su precio aunque la oferta siga.
          </span>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">
          Productos de la tienda en línea ({selected.size} elegido{selected.size === 1 ? "" : "s"})
        </legend>
        <Input
          type="search"
          aria-label="Buscar producto para la oferta"
          placeholder="Buscar producto"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="sm:max-w-sm"
        />
        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
          {shown.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                <input type="checkbox" className="h-4 w-4" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatCurrency(p.minPrice)}
                  {Number.isInteger(pct) && pct >= MIN_FLASH_PERCENT && pct <= MAX_FLASH_PERCENT && (
                    <> → {formatCurrency(flashPrice(p.minPrice, pct))}</>
                  )}
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Ningún producto con esa búsqueda.</li>}
        </ul>
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Creando…" : "Crear oferta"}
        </Button>
      </div>
    </form>
  );
}

export function FlashSaleList({ sales }: { sales: FlashSaleView[] }) {
  const router = useRouter();
  const notify = useToast();
  const [, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<FlashSaleView | null>(null);
  const [error, setError] = useState<string | null>(null);

  function doCancel(sale: FlashSaleView) {
    setConfirming(null);
    setError(null);
    startTransition(async () => {
      try {
        await cancel({ id: sale.id });
        notify(`Oferta "${sale.name}" cancelada.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cancelar.");
      }
    });
  }

  if (sales.length === 0) return <p className="text-sm text-muted-foreground">Aún no hay ofertas relámpago.</p>;
  return (
    <div className="flex flex-col gap-3">
      {error && <Alert variant="error">{error}</Alert>}
      <ul className="flex flex-col divide-y">
        {sales.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 py-3 text-sm" data-testid={`oferta-${s.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {s.name} <span className="tabular-nums">−{s.percent}%</span>
                  <Badge variant={STATE_BADGE[s.state]}>{FLASH_STATE_LABELS[s.state]}</Badge>
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(s.startsAt)} → {formatDateTime(s.endsAt)}
                  {s.unitLimit !== null ? ` · ${s.unitLimit} piezas en oferta por producto` : " · sin tope de piezas"}
                </p>
              </div>
              {(s.state === "activa" || s.state === "programada") && (
                <Button variant="outline" className="min-h-11" onClick={() => setConfirming(s)}>
                  Cancelar oferta
                </Button>
              )}
            </div>
            <p className="text-muted-foreground" data-testid="oferta-resultado">
              {s.orders === 1 ? "1 pedido" : `${s.orders} pedidos`} · {s.units === 1 ? "1 pieza" : `${s.units} piezas`} ·{" "}
              {formatCurrency(s.revenue)} vendidos · {formatCurrency(s.discountGiven)} de descuento
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {s.products.map((p) => (
                <li key={p.id} className="rounded-full border px-2.5 py-0.5 text-xs">
                  {p.name}
                  {p.sold > 0 && <span className="text-muted-foreground"> · {p.sold} pedida{p.sold === 1 ? "" : "s"}</span>}
                  {p.remaining === 0 && <span className="font-medium"> · tope alcanzado</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={confirming !== null}
        title="Cancelar oferta"
        message={
          confirming && (
            <>
              Los productos de &quot;{confirming.name}&quot; regresan a su precio en la tienda en este momento. Los pedidos ya hechos
              conservan su precio de oferta.
            </>
          )
        }
        confirmLabel="Cancelar oferta"
        cancelLabel="No, dejarla"
        destructive
        onConfirm={() => confirming && doCancel(confirming)}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
