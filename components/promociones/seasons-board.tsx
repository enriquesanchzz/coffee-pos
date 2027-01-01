"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SeasonView } from "@/lib/seasons";
import { MAX_LEAD_DAYS, MONTH_NAMES, SEASON_NOTES_MAX, formatSeasonRange, statusPhrase } from "@/lib/seasons-shared";
import { withActionErrors } from "@/lib/action-result";
import {
  deleteSeason as deleteSeasonAction,
  saveSeason as saveSeasonAction,
  setSeasonActive as setSeasonActiveAction,
} from "@/actions/seasons";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

const saveSeason = withActionErrors(saveSeasonAction);
const setSeasonActive = withActionErrors(setSeasonActiveAction);
const deleteSeason = withActionErrors(deleteSeasonAction);

type Draft = {
  seasonId: string | null;
  name: string;
  startMonth: number;
  startDay: string;
  endMonth: number;
  endDay: string;
  leadDays: string;
  notes: string;
};

const keyLabel = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return `${d} ${MONTH_NAMES[m - 1].slice(0, 3)} ${y}`;
};

export function SeasonsBoard({ seasons, employeeId }: { seasons: SeasonView[]; employeeId: string }) {
  const router = useRouter();
  const notify = useToast();
  const [isPending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<SeasonView | null>(null);

  function open(s?: SeasonView) {
    setError(null);
    setDraft(
      s
        ? {
            seasonId: s.id,
            name: s.name,
            startMonth: s.startMonth,
            startDay: String(s.startDay),
            endMonth: s.endMonth,
            endDay: String(s.endDay),
            leadDays: String(s.leadDays),
            notes: s.notes ?? "",
          }
        : { seasonId: null, name: "", startMonth: 1, startDay: "1", endMonth: 1, endDay: "7", leadDays: "21", notes: "" }
    );
  }

  function run(task: () => Promise<unknown>, ok: string, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        after?.();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const monthSelect = (id: string, value: number, onChange: (m: number) => void, label: string) => (
    <Select id={id} aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {MONTH_NAMES.map((m, i) => (
        <option key={m} value={i + 1}>
          {m}
        </option>
      ))}
    </Select>
  );

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button type="button" onClick={() => open()}>
          Nueva temporada
        </Button>
      </div>

      <ul className="flex flex-col gap-3" aria-label="Temporadas">
        {seasons.map((s) => {
          const restock = s.top.filter((t) => t.active && t.stock !== null && t.stock < t.quantity);
          return (
            <li key={s.id}>
              <Card className={`rounded-2xl border-0 bg-card shadow-none ${s.isActive ? "" : "opacity-70"}`}>
                <CardContent className="flex flex-col gap-2 pt-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium">{s.name}</h3>
                        <span className="text-muted-foreground">{formatSeasonRange(s)}</span>
                        {!s.isActive ? (
                          <Badge variant="outline">Desactivada</Badge>
                        ) : s.status === "EN_CURSO" ? (
                          <Badge variant="success">{statusPhrase(s)}</Badge>
                        ) : s.status === "PROXIMA" ? (
                          <Badge variant="warning">{statusPhrase(s)}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {statusPhrase(s)} · aviso {s.leadDays} días antes
                          </span>
                        )}
                      </div>
                      {s.notes && <p className="text-muted-foreground">{s.notes}</p>}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button type="button" variant="outline" className="min-h-11" onClick={() => open(s)} aria-label={`Editar ${s.name}`}>
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        disabled={isPending}
                        onClick={() =>
                          run(
                            () => setSeasonActive({ employeeId, seasonId: s.id, isActive: !s.isActive }),
                            s.isActive ? `${s.name} desactivada.` : `${s.name} activada.`
                          )
                        }
                      >
                        {s.isActive ? "Desactivar" : "Activar"}
                      </Button>
                      <Button type="button" variant="ghost" className="min-h-11" onClick={() => setRemoving(s)} aria-label={`Borrar ${s.name}`}>
                        Borrar
                      </Button>
                    </div>
                  </div>

                  <p data-testid="season-last-year">
                    El año pasado ({keyLabel(s.lastYear.startKey)} – {keyLabel(s.lastYear.endKey)}):{" "}
                    {s.lastYear.sales > 0
                      ? `${formatCurrency(s.lastYear.revenue)} en ${s.lastYear.sales} ${s.lastYear.sales === 1 ? "venta" : "ventas"}.`
                      : "sin ventas registradas."}
                  </p>
                  {s.soFar && (
                    <p data-testid="season-so-far">
                      Este año van {formatCurrency(s.soFar.revenue)}
                      {s.soFar.change !== null
                        ? `, ${s.soFar.change >= 0 ? "+" : ""}${s.soFar.change}% contra los mismos días del año pasado (${formatCurrency(s.soFar.lastYearRevenue)}).`
                        : "."}
                    </p>
                  )}

                  {s.top.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <h4 className="text-xs font-medium uppercase text-muted-foreground">Lo más vendido el año pasado</h4>
                      <table className="w-full text-sm" aria-label={`Lo más vendido en ${s.name}`}>
                        <thead className="text-left text-xs text-muted-foreground">
                          <tr>
                            <th className="font-normal">Producto</th>
                            <th className="text-right font-normal">Vendidas</th>
                            <th className="text-right font-normal">Hay hoy</th>
                          </tr>
                        </thead>
                        <tbody>
                          {s.top.map((t) => (
                            <tr key={t.variantId}>
                              <td>
                                {t.label}
                                {!t.active && <span className="text-xs text-muted-foreground"> · ya no se vende</span>}
                              </td>
                              <td className="text-right tabular-nums">{t.quantity}</td>
                              <td
                                className={`text-right tabular-nums ${t.active && t.stock !== null && t.stock < t.quantity ? "font-medium text-warning" : ""}`}
                              >
                                {t.stock ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {restock.length > 0 && (
                        <p className="text-xs text-warning">
                          {restock.length === 1 ? "1 producto tiene" : `${restock.length} productos tienen`} menos piezas de las que se
                          vendieron el año pasado: revisa Compras.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)} title={draft?.seasonId ? "Editar temporada" : "Nueva temporada"}>
        {draft && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  saveSeason({
                    employeeId,
                    seasonId: draft.seasonId,
                    name: draft.name,
                    startMonth: draft.startMonth,
                    startDay: Number(draft.startDay),
                    endMonth: draft.endMonth,
                    endDay: Number(draft.endDay),
                    leadDays: Number(draft.leadDays),
                    notes: draft.notes,
                  }),
                "Temporada guardada.",
                () => setDraft(null)
              );
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="season-name">Nombre</Label>
              <Input
                id="season-name"
                value={draft.name}
                maxLength={60}
                placeholder="ej. Regreso a clases"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="h-11"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="season-start-day">Empieza</Label>
                <div className="flex gap-2">
                  <Input
                    id="season-start-day"
                    inputMode="numeric"
                    className="h-10 w-16"
                    value={draft.startDay}
                    onChange={(e) => setDraft({ ...draft, startDay: e.target.value })}
                  />
                  {monthSelect("season-start-month", draft.startMonth, (m) => setDraft({ ...draft, startMonth: m }), "Mes de inicio")}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="season-end-day">Termina</Label>
                <div className="flex gap-2">
                  <Input
                    id="season-end-day"
                    inputMode="numeric"
                    className="h-10 w-16"
                    value={draft.endDay}
                    onChange={(e) => setDraft({ ...draft, endDay: e.target.value })}
                  />
                  {monthSelect("season-end-month", draft.endMonth, (m) => setDraft({ ...draft, endMonth: m }), "Mes de fin")}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="season-lead">Avisar días antes</Label>
              <Input
                id="season-lead"
                type="number"
                min={0}
                max={MAX_LEAD_DAYS}
                value={draft.leadDays}
                onChange={(e) => setDraft({ ...draft, leadDays: e.target.value })}
                className="h-10 w-24"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="season-notes">Qué preparar</Label>
              <Input
                id="season-notes"
                value={draft.notes}
                maxLength={SEASON_NOTES_MAX}
                placeholder="ej. Mochilas, loncheras y bebidas frías"
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                className="h-11"
              />
            </div>
            <p className="text-xs text-muted-foreground">Se repite cada año. Si termina antes de empezar (ej. 20 dic – 6 ene), cruza el año.</p>
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" className="h-11" disabled={isPending}>
              Guardar temporada
            </Button>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!removing}
        onCancel={() => setRemoving(null)}
        title={`¿Borrar ${removing?.name ?? "la temporada"}?`}
        message="Sale del calendario. Las ventas no cambian."
        confirmLabel="Borrar"
        destructive
        onConfirm={() => {
          const s = removing;
          if (!s) return;
          run(() => deleteSeason({ employeeId, seasonId: s.id }), `${s.name} se mandó a la papelera.`, () => setRemoving(null));
        }}
      />
    </div>
  );
}
