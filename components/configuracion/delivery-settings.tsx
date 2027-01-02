"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import { ZONE_AREA_MAX, ZONE_NAME_MAX, zoneLabel } from "@/lib/delivery-zones-shared";
import { DELIVERY_POINTS_MAX, TIME_SLOTS_MAX, WEEKDAYS, deliveryDaysPhrase, formatTimeSlot } from "@/lib/delivery-schedule-shared";
import type { DeliveryAdminState, DeliveryZoneAdmin } from "@/lib/delivery-zones";
import {
  deleteDeliveryZone as deleteDeliveryZoneAction,
  saveDeliveryZone as saveDeliveryZoneAction,
  setDeliveryZoneActive as setDeliveryZoneActiveAction,
  updateDeliverySettings as updateDeliverySettingsAction,
} from "@/actions/delivery-zones";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateDeliverySettings = withActionErrors(updateDeliverySettingsAction);
const saveDeliveryZone = withActionErrors(saveDeliveryZoneAction);
const setDeliveryZoneActive = withActionErrors(setDeliveryZoneActiveAction);
const deleteDeliveryZone = withActionErrors(deleteDeliveryZoneAction);


export function DeliverySettings({ state }: { state: DeliveryAdminState }) {
  const [enabled, setEnabled] = useSyncedState(state.enabled);
  const [sameDay, setSameDay] = useSyncedState(state.cutoff !== null);
  const [cutoff, setCutoff] = useSyncedState(state.cutoff ?? "12:00");
  const activeZones = state.zones.filter((z) => z.isActive).length;

  return (
    <>
      <SettingsCard
        title="Envío a domicilio"
        description="Para la tienda en línea y las ventas a domicilio en caja. El costo y el envío gratis dependen de la zona."
        onSave={() =>
          updateDeliverySettings({
            enabled,
            cutoff: sameDay ? cutoff : null,
          })
        }
      >
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <span className="font-medium">Ofrecer envío a domicilio en la tienda en línea</span>
            <span className="block text-muted-foreground">
              Apagado, el cliente ya no ve el envío en el producto ni en el carrito. En caja se puede seguir cobrando.
            </span>
          </span>
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Entregas programadas</legend>
          <p className="text-xs text-muted-foreground">
            En las zonas con días de reparto el cliente elige qué día recibe su pedido. Antes de la hora límite puede pedirlo para
            hoy, si ese día se reparte en su zona.
          </p>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <input type="checkbox" checked={sameDay} onChange={(e) => setSameDay(e.target.checked)} />
            Entregar el mismo día si piden antes de
            <Input
              type="time"
              aria-label="Hora límite para entregar el mismo día"
              className="h-9 w-28"
              value={cutoff}
              disabled={!sameDay}
              onChange={(e) => setCutoff(e.target.value)}
            />
          </label>
        </fieldset>
        {enabled && activeZones === 0 && (
          <Alert variant="warning">Sin zonas activas no se ofrece el envío. Agrega o activa una zona abajo.</Alert>
        )}
      </SettingsCard>

      <ZonesCard zones={state.zones} />
    </>
  );
}

function ZonesCard({ zones }: { zones: DeliveryZoneAdmin[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Zonas</CardTitle>
        <p className="text-sm text-muted-foreground">
          El cliente elige su zona al pedir con envío; con una sola zona activa se elige sola. Apaga una zona para dejar de
          entregar ahí sin perder los pedidos que ya tiene.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {zones.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay zonas.</p>}
        <ul className="flex flex-col gap-3" aria-label="Zonas de envío">
          {zones.map((zone) =>
            editing === zone.id ? (
              <li key={zone.id}>
                <ZoneForm zone={zone} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <ZoneRow key={zone.id} zone={zone} onEdit={() => setEditing(zone.id)} />
            )
          )}
        </ul>
        {adding ? (
          <ZoneForm onDone={() => setAdding(false)} />
        ) : (
          <div>
            <Button type="button" variant="outline" onClick={() => setAdding(true)}>
              Agregar zona
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function useRun() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  function run(task: () => Promise<unknown>, ok: string, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        after?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
      router.refresh();
    });
  }
  return { run, error, isPending };
}

function ZoneRow({ zone, onEdit }: { zone: DeliveryZoneAdmin; onEdit: () => void }) {
  const { run, error, isPending } = useRun();
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label={zoneLabel(zone.name)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <span className="break-words">{zone.name}</span>
            {zone.isActive ? <Badge variant="success">Activa</Badge> : <Badge variant="outline">Apagada</Badge>}
          </p>
          {zone.area && <p className="break-words text-sm text-muted-foreground">{zone.area}</p>}
          <p className="text-sm text-muted-foreground">
            {deliveryDaysPhrase(zone.deliveryDays)
              ? `Reparto: ${deliveryDaysPhrase(zone.deliveryDays)}`
              : "Sin días de reparto (sin fecha de entrega)"}
            {zone.timeSlots.length > 0 && ` · ${zone.timeSlots.map(formatTimeSlot).join(", ")}`}
          </p>
          {zone.deliveryPoints.length > 0 && (
            <p className="break-words text-sm text-muted-foreground">
              {zone.homeDelivery ? "A domicilio o en" : "Solo en"}: {zone.deliveryPoints.join(" · ")}
            </p>
          )}
          <p className="text-sm">
            Envío <span className="font-semibold tabular-nums">{formatCurrency(zone.fee)}</span>
            {" · "}
            {zone.freeFrom !== null ? (
              <>
                gratis desde <span className="font-semibold tabular-nums">{formatCurrency(zone.freeFrom)}</span>
              </>
            ) : (
              <span className="text-muted-foreground">sin envío gratis</span>
            )}
            {zone.orderCount > 0 && (
              <span className="text-muted-foreground">
                {" "}
                · {zone.orderCount} {zone.orderCount === 1 ? "pedido" : "pedidos"}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onEdit} aria-label={`Editar ${zone.name}`}>
            Editar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            aria-label={`${zone.isActive ? "Apagar" : "Activar"} ${zone.name}`}
            onClick={() =>
              run(
                () => setDeliveryZoneActive({ id: zone.id, isActive: !zone.isActive }),
                zone.isActive ? `${zoneLabel(zone.name)} apagada.` : `${zoneLabel(zone.name)} activa.`
              )
            }
          >
            {zone.isActive ? "Apagar" : "Activar"}
          </Button>
          {zone.orderCount === 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isPending}
              aria-label={`Borrar ${zone.name}`}
              onClick={() => setConfirmDelete(true)}
            >
              Borrar
            </Button>
          )}
        </div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <ConfirmDialog
        open={confirmDelete}
        title={`¿Borrar la zona ${zone.name}?`}
        message="Si ya se cobró en alguna venta no se puede borrar; en ese caso apágala."
        confirmLabel="Borrar"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          run(() => deleteDeliveryZone({ id: zone.id }), `${zoneLabel(zone.name)} borrada.`);
        }}
      />
    </li>
  );
}

function ZoneForm({ zone, onDone }: { zone?: DeliveryZoneAdmin; onDone: () => void }) {
  const { run, error, isPending } = useRun();
  const [name, setName] = useState(zone?.name ?? "");
  const [area, setArea] = useState(zone?.area ?? "");
  const [fee, setFee] = useState(zone ? String(zone.fee) : "");
  const [freeFrom, setFreeFrom] = useState(zone?.freeFrom != null ? String(zone.freeFrom) : "");
  const [days, setDays] = useState<number[]>(zone?.deliveryDays ?? []);
  const [homeDelivery, setHomeDelivery] = useState(zone?.homeDelivery ?? true);
  const [points, setPoints] = useState((zone?.deliveryPoints ?? []).join("\n"));
  const [slots, setSlots] = useState(
    (zone?.timeSlots ?? []).map((s) => {
      const [from, to] = s.split("-");
      return { from, to };
    })
  );
  const setSlot = (i: number, patch: Partial<{ from: string; to: string }>) =>
    setSlots((list) => list.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const prefix = zone ? `zona-${zone.id}` : "zona-nueva";

  return (
    <form
      className="flex flex-col gap-3 rounded-md border border-primary/40 p-3"
      aria-label={zone ? `Editar zona ${zone.name}` : "Zona nueva"}
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => saveDeliveryZone({
              id: zone?.id,
              name,
              area,
              fee: fee.trim() === "" ? NaN : Number(fee),
              freeFrom: freeFrom.trim() === "" ? null : Number(freeFrom),
              deliveryDays: days,
              homeDelivery,
              deliveryPoints: points.split("\n").map((p) => p.trim()).filter(Boolean),
              // Un renglón vacío no cuenta; uno a medias lo rechaza el servidor.
              timeSlots: slots.filter((s) => s.from || s.to).map((s) => `${s.from}-${s.to}`),
            }),
          zone ? `${zoneLabel(name.trim())} guardada.` : `${zoneLabel(name.trim())} agregada.`,
          onDone
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-name`}>Nombre de la zona</Label>
          <Input
            id={`${prefix}-name`}
            maxLength={ZONE_NAME_MAX}
            placeholder="ej. Centro"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-fee`}>Costo de envío ($)</Label>
          <Input
            id={`${prefix}-fee`}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-free-from`}>Envío gratis desde ($, opcional)</Label>
          <Input
            id={`${prefix}-free-from`}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder="Sin envío gratis"
            value={freeFrom}
            onChange={(e) => setFreeFrom(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${prefix}-area`}>Colonias que cubre (opcional)</Label>
        <Input
          id={`${prefix}-area`}
          maxLength={ZONE_AREA_MAX}
          placeholder="ej. Centro, Providencia, Las Américas"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">El cliente lo ve al elegir su zona.</p>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">Días de reparto (opcional)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d} className="flex min-h-9 items-center gap-1.5 text-sm capitalize">
              <input
                type="checkbox"
                checked={days.includes(d)}
                onChange={(e) => setDays((prev) => (e.target.checked ? [...prev, d] : prev.filter((x) => x !== d)))}
              />
              {WEEKDAYS[d]}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Con días, el cliente elige qué día recibe su pedido y aparece en la hoja de ruta de ese día. Sin días, se entrega en cuanto
          esté listo.
        </p>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Horarios de entrega (opcional)</legend>
        {slots.map((slot, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <Input
              type="time"
              aria-label={`Horario ${i + 1}, desde`}
              className="h-11 w-32 min-w-0 appearance-none"
              value={slot.from}
              onChange={(e) => setSlot(i, { from: e.target.value })}
            />
            a
            <Input
              type="time"
              aria-label={`Horario ${i + 1}, hasta`}
              className="h-11 w-32 min-w-0 appearance-none"
              value={slot.to}
              onChange={(e) => setSlot(i, { to: e.target.value })}
            />
            <Button type="button" variant="ghost" className="min-h-11" aria-label={`Quitar horario ${i + 1}`} onClick={() => setSlots((l) => l.filter((_, n) => n !== i))}>
              Quitar
            </Button>
          </div>
        ))}
        {slots.length < TIME_SLOTS_MAX && (
          <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setSlots((l) => [...l, { from: "", to: "" }])}>
            Agregar horario
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          El cliente elige uno, para todos los días de reparto marcados arriba. Sin horarios, solo elige el día.
        </p>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Dónde se entrega</legend>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={homeDelivery} onChange={(e) => setHomeDelivery(e.target.checked)} />
          En el domicilio del cliente
        </label>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-points`}>Puntos de entrega (opcional)</Label>
          <textarea
            id={`${prefix}-points`}
            rows={3}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            placeholder={"Uno por renglón, ej.\nJardín principal, junto al kiosco"}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Uno por renglón, hasta {DELIVERY_POINTS_MAX}. El cliente elige entre su domicilio y estos puntos.
          </p>
        </div>
      </fieldset>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isPending}>
          {zone ? "Guardar zona" : "Agregar zona"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
