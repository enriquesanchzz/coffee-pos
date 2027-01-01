"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SettingsHeader } from "@/components/configuracion/settings-header";
import { filterPillClass } from "@/components/layout/module-classes";
import { Fact, Facts, PanelLayout, SplitScreen } from "@/components/layout/module-screen";
import { SearchField } from "@/components/layout/search-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { AUDIT_CATEGORIES, type AuditDetail } from "@/lib/audit-shared";
import { cn } from "@/lib/utils";

export type AuditEntry = AuditDetail & {
  id: string;
  day: string;
  dayLabel: string;
  time: string;
  dateTime: string;
  action: string;
  category: string | null;
  summary: string;
  actor: string;
  ip: string | null;
  saleId: string | null;
};

type Filters = { categoria: string; empleado: string; desde: string; hasta: string; q: string };

// Los tipos que más se buscan van a la vista; todos están en "Más filtros".
const QUICK: [string, string][] = [
  ["", "Todo"],
  ["catalogo", "Productos"],
  ["caja", "Caja"],
  ["sesion", "Accesos"],
];

export function AuditBoard({
  entries,
  actors,
  total,
  page,
  pages,
  filters,
}: {
  entries: AuditEntry[];
  actors: { id: string; name: string }[];
  total: number;
  page: number;
  pages: number;
  filters: Filters;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Los filtros viven en la dirección y se aplican al tocarlos.
  function hrefWith(changes: Record<string, string>) {
    const params = new URLSearchParams(searchParams?.toString());
    params.delete("entrada");
    params.delete("pagina");
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname!;
  }
  const setFilter = (changes: Partial<Filters>) => router.replace(hrefWith(changes), { scroll: false });

  const [query, setQuery] = useState(filters.q);
  const setFilterRef = useRef(setFilter);
  setFilterRef.current = setFilter;
  useEffect(() => {
    if (query.trim() === filters.q) return;
    const timer = setTimeout(() => setFilterRef.current({ q: query.trim() }), 350);
    return () => clearTimeout(timer);
  }, [query, filters.q]);

  const hidden = [filters.empleado, filters.desde, filters.hasta, QUICK.some(([key]) => key === filters.categoria) ? "" : filters.categoria].filter(Boolean).length;
  const [more, setMore] = useState(hidden > 0);
  // Los campos no dependen de la respuesta del servidor (se borraría lo que
  // se está escribiendo); al quitar los filtros se vuelven a montar.
  const [resets, setResets] = useState(0);

  // La entrada abierta también va en la dirección: se puede compartir y en
  // celular "Atrás" regresa a la lista.
  const openId = searchParams?.get("entrada") ?? null;
  const opened = entries.find((e) => e.id === openId) ?? null;
  const selected = opened ?? entries[0] ?? null;
  const pushed = useRef(false);
  function openEntry(id: string) {
    const params = new URLSearchParams(searchParams?.toString());
    params.set("entrada", id);
    const url = `${pathname}?${params.toString()}`;
    if (opened) {
      window.history.replaceState(null, "", url);
    } else {
      pushed.current = true;
      window.history.pushState(null, "", url);
    }
  }
  function closeEntry() {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
      return;
    }
    const params = new URLSearchParams(searchParams?.toString());
    params.delete("entrada");
    window.history.replaceState(null, "", params.size ? `${pathname}?${params.toString()}` : pathname!);
  }

  const days: { day: string; label: string; entries: AuditEntry[] }[] = [];
  for (const entry of entries) {
    const last = days[days.length - 1];
    if (last?.day === entry.day) last.entries.push(entry);
    else days.push({ day: entry.day, label: entry.dayLabel, entries: [entry] });
  }

  const header = (
    <SettingsHeader title="Bitácora">
      <SearchField label="Buscar en la bitácora" placeholder="Folio o producto" value={query} onChange={(v) => setQuery(v.slice(0, 80))} />
      <div role="group" aria-label="Filtros" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
        {QUICK.map(([key, label]) => (
          <button key={label} type="button" aria-pressed={filters.categoria === key} onClick={() => setFilter({ categoria: key })} className={filterPillClass(filters.categoria === key)}>
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={more}
          aria-controls="bitacora-mas-filtros"
          onClick={() => setMore((v) => !v)}
          className={cn(filterPillClass(false), hidden > 0 && "border-primary dark:border-foreground")}
        >
          Más filtros{hidden > 0 ? ` · ${hidden}` : ""}
        </button>
      </div>
      {more && (
        <div key={resets} id="bitacora-mas-filtros" className="grid grid-cols-2 gap-3 rounded-2xl bg-card p-4 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="bitacora-categoria">Tipo</Label>
            <Select key={filters.categoria} id="bitacora-categoria" defaultValue={filters.categoria} onChange={(e) => setFilter({ categoria: e.target.value })}>
              <option value="">Todo</option>
              {Object.entries(AUDIT_CATEGORIES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="bitacora-empleado">Quién</Label>
            <Select id="bitacora-empleado" defaultValue={filters.empleado} onChange={(e) => setFilter({ empleado: e.target.value })}>
              <option value="">Todos</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          <DateFilter id="bitacora-desde" label="Desde" value={filters.desde} onChange={(desde) => setFilter({ desde })} />
          <DateFilter id="bitacora-hasta" label="Hasta" value={filters.hasta} onChange={(hasta) => setFilter({ hasta })} />
          {(hidden > 0 || filters.q) && (
            <Button
              type="button"
              variant="outline"
              className="col-span-full min-h-11 justify-self-start"
              onClick={() => {
                setQuery("");
                setResets((n) => n + 1);
                router.replace(pathname!, { scroll: false });
              }}
            >
              Quitar filtros
            </Button>
          )}
        </div>
      )}
    </SettingsHeader>
  );

  return (
    <SplitScreen header={header} panel={selected && <EntryPanel entry={selected} onBack={closeEntry} />} panelLabel="Detalle" panelOpen={!!opened} onPanelClose={closeEntry}>
      <p className="px-1 pb-2 text-sm text-muted-foreground" data-testid="bitacora-total" role="status">
        {total === 0 ? "Sin movimientos con estos filtros." : `${total.toLocaleString("es-MX")} ${total === 1 ? "movimiento" : "movimientos"}`}
      </p>
      <div data-testid="bitacora" className="flex flex-col gap-4">
        {days.map((group) => (
          <section key={group.day} aria-label={group.label}>
            <h2 className="px-1 pb-2 text-base font-semibold">{group.label}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
              {group.entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => openEntry(entry.id)}
                    aria-current={entry === selected ? "true" : undefined}
                    className={cn(
                      "flex w-full flex-col px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
                      entry === selected ? "max-md:hover:bg-muted md:bg-warning-muted" : "hover:bg-muted"
                    )}
                  >
                    <span className="break-words text-base font-semibold leading-6">{entry.action}</span>
                    <span className="break-words text-base leading-6">{entry.summary}</span>
                    <span className={cn("text-sm text-muted-foreground", entry === selected && "md:text-foreground")}>
                      {entry.time} · {entry.actor}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {pages > 1 && (
        <nav aria-label="Páginas" className="flex flex-wrap items-center justify-between gap-2 pt-4 text-base">
          {page > 1 ? (
            <Link href={hrefWith({ pagina: page > 2 ? String(page - 1) : "" })} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
              Más recientes
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link href={hrefWith({ pagina: String(page + 1) })} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
              Más antiguos
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </SplitScreen>
  );
}

function DateFilter({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        defaultValue={value}
        // Mientras se teclea el año pasa por 0002, 0020…
        onChange={(e) => (e.target.value === "" || e.target.value >= "2000") && onChange(e.target.value)}
      />
    </div>
  );
}

function EntryPanel({ entry, onBack }: { entry: AuditEntry; onBack: () => void }) {
  return (
    <PanelLayout title={entry.action} folio={entry.time} onBack={onBack}>
      <p className="break-words text-base">{entry.summary}</p>
      {entry.changes.length > 0 && (
        <section aria-label="Qué cambió" className="flex flex-col gap-3">
          <h3 className="border-b border-border pb-2 text-base font-semibold">Qué cambió</h3>
          {entry.changes.map((change, i) => (
            <div key={i}>
              {change.field && <p className="break-words text-sm text-muted-foreground">{change.field}</p>}
              <Facts>
                <Fact label="Antes">{change.before}</Fact>
                <Fact label="Después">{change.after}</Fact>
              </Facts>
            </div>
          ))}
        </section>
      )}
      <section aria-label="Registro" className="flex flex-col gap-3">
        <h3 className="border-b border-border pb-2 text-base font-semibold">Registro</h3>
        <Facts>
          {entry.category && <Fact label="Tipo">{entry.category}</Fact>}
          <Fact label="Quién">{entry.actor}</Fact>
          <Fact label="Cuándo">{entry.dateTime}</Fact>
          {entry.ip && <Fact label="Equipo">{entry.ip}</Fact>}
          {entry.extra.map(({ label, value }) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
        </Facts>
      </section>
      {entry.saleId && (
        <Link href={`/ventas/${entry.saleId}`} className={buttonVariants({ variant: "outline", className: "min-h-12 rounded-2xl text-base" })}>
          Ver venta
        </Link>
      )}
    </PanelLayout>
  );
}
