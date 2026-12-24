"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { KitRow } from "@/lib/kits";
import { MAX_COMPONENT_QUANTITY, MAX_KIT_COMPONENTS, describeKitComponents, kitSavings } from "@/lib/kits-shared";
import { marginPercent } from "@/lib/catalog-quality-shared";
import { withActionErrors } from "@/lib/action-result";
import { saveKit as saveKitAction, setKitActive as setKitActiveAction } from "@/actions/kits";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/components/ui/toast";

const saveKit = withActionErrors(saveKitAction);
const setKitActive = withActionErrors(setKitActiveAction);

type Option = { id: string; label: string; price: number };
type Category = { id: string; name: string; parent: { name: string } | null };
type Draft = {
  productId: string | null;
  name: string;
  categoryId: string;
  price: string;
  showOnline: boolean;
  components: { variantId: string; quantity: number }[];
};

const EMPTY: Draft = { productId: null, name: "", categoryId: "", price: "", showOnline: true, components: [] };

export function KitEditor({
  kits,
  options,
  categories,
  employeeId,
  tax,
}: {
  kits: KitRow[];
  options: Option[];
  categories: Category[];
  employeeId: string;
  tax: { taxMode: string; taxRatePercent: number };
}) {
  const router = useRouter();
  const notify = useToast();
  const [isPending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  function open(kit?: KitRow) {
    setError(null);
    setQuery("");
    setDraft(
      kit
        ? {
            productId: kit.productId,
            name: kit.name,
            categoryId: kit.categoryId,
            price: String(kit.price),
            showOnline: kit.showOnline,
            components: kit.components.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
          }
        : { ...EMPTY, categoryId: categories[0]?.id ?? "" }
    );
  }

  function run(task: () => Promise<unknown>, ok: string, close = false) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        if (close) setDraft(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const taken = new Set(draft?.components.map((c) => c.variantId));
    return options.filter((o) => !taken.has(o.id) && (!q || o.label.toLowerCase().includes(q))).slice(0, 30);
  }, [options, query, draft]);

  const preview = draft
    ? kitSavings(
        Number(draft.price) || 0,
        draft.components.map((c) => ({ quantity: c.quantity, price: byId.get(c.variantId)?.price ?? 0 }))
      )
    : null;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button type="button" onClick={() => open()}>
          Nuevo kit
        </Button>
      </div>

      {kits.length === 0 ? (
        <Card>
          <CardContent className="pt-4 text-sm text-muted-foreground">
            Aún no hay kits. Arma uno con piezas que ya vendes, por ejemplo collar, correa y placa, con un precio de paquete.
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Kits">
          {kits.map((kit) => {
            const margin = kit.cost !== null ? marginPercent(kit.price, kit.cost, tax) : null;
            return (
              <li key={kit.productId}>
                <Card className={kit.isActive ? "" : "opacity-70"}>
                  <CardContent className="flex flex-col gap-2 pt-4 text-sm sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{kit.name}</span>
                        {!kit.isActive && <Badge variant="outline">Desactivado</Badge>}
                        {kit.isActive && kit.available === 0 && <Badge variant="warning">Sin piezas</Badge>}
                        {kit.isActive && !kit.showOnline && <Badge variant="secondary">Solo en caja</Badge>}
                      </div>
                      <span className="text-muted-foreground">
                        {describeKitComponents(kit.components.map((c) => ({ quantity: c.quantity, label: c.label })))}
                      </span>
                      <span>
                        {formatCurrency(kit.price)}
                        {kit.savings > 0 && (
                          <span className="text-muted-foreground">
                            {" "}
                            · sueltas {formatCurrency(kit.separate)}, ahorra {formatCurrency(kit.savings)} ({kit.savingsPercent}%)
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Alcanza para {kit.available} {kit.available === 1 ? "kit" : "kits"}
                        {kit.cost !== null ? ` · costo ${formatCurrency(kit.cost)}` : " · sin costo de proveedor en alguna pieza"}
                        {margin !== null ? ` · margen ${margin}%` : ""}
                      </span>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => open(kit)} aria-label={`Editar ${kit.name}`}>
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          run(
                            () => setKitActive({ employeeId, productId: kit.productId, isActive: !kit.isActive }),
                            kit.isActive ? `${kit.name} ya no se vende.` : `${kit.name} se vende de nuevo.`
                          )
                        }
                      >
                        {kit.isActive ? "Desactivar" : "Reactivar"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)} title={draft?.productId ? "Editar kit" : "Nuevo kit"}>
        {draft && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  saveKit({
                    employeeId,
                    productId: draft.productId,
                    name: draft.name,
                    categoryId: draft.categoryId,
                    price: Number(draft.price),
                    showOnline: draft.showOnline,
                    components: draft.components,
                  }),
                draft.productId ? "Kit guardado." : `Kit ${draft.name.trim()} creado.`,
                true
              );
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="kit-name">Nombre</Label>
              <Input
                id="kit-name"
                value={draft.name}
                maxLength={80}
                placeholder="ej. Kit de paseo"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="h-11"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="kit-category">Categoría</Label>
                <Select id="kit-category" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parent ? `${c.parent.name} › ${c.name}` : c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="kit-price">Precio del kit</Label>
                <Input
                  id="kit-price"
                  inputMode="decimal"
                  value={draft.price}
                  onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                  className="h-11"
                />
              </div>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Piezas</legend>
              {draft.components.length === 0 && <p className="text-sm text-muted-foreground">Agrega al menos 2 piezas.</p>}
              {draft.components.map((c, i) => {
                const option = byId.get(c.variantId);
                return (
                  <div key={c.variantId} className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={1}
                      max={MAX_COMPONENT_QUANTITY}
                      value={c.quantity}
                      aria-label={`Cantidad de ${option?.label ?? "pieza"}`}
                      onChange={(e) => {
                        const components = [...draft.components];
                        components[i] = { ...c, quantity: Math.max(1, Math.min(MAX_COMPONENT_QUANTITY, Math.floor(Number(e.target.value) || 1))) };
                        setDraft({ ...draft, components });
                      }}
                      className="h-10 w-20"
                    />
                    <span className="flex-1 text-sm">
                      {option?.label ?? "Pieza que ya no se vende"}
                      {option && <span className="text-muted-foreground"> · {formatCurrency(option.price)}</span>}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Quitar ${option?.label ?? "pieza"}`}
                      onClick={() => setDraft({ ...draft, components: draft.components.filter((x) => x.variantId !== c.variantId) })}
                    >
                      Quitar
                    </Button>
                  </div>
                );
              })}
              {draft.components.length < MAX_KIT_COMPONENTS && (
                <Combobox
                  id="kit-add-piece"
                  aria-label="Agregar pieza"
                  options={filtered.map((o) => ({ value: o.id, label: o.label, description: formatCurrency(o.price) }))}
                  value={null}
                  onQueryChange={setQuery}
                  onChange={(id) => {
                    setDraft({ ...draft, components: [...draft.components, { variantId: id, quantity: 1 }] });
                    setQuery("");
                  }}
                  placeholder="Agregar pieza: busca un producto de Pet Shop"
                  emptyText="No hay productos con ese nombre."
                />
              )}
            </fieldset>

            {preview && preview.separate > 0 && (
              <p className="text-sm text-muted-foreground" data-testid="kit-preview">
                Sueltas cuestan {formatCurrency(preview.separate)}.{" "}
                {preview.savings > 0
                  ? `El cliente ahorra ${formatCurrency(preview.savings)} (${preview.percent}%).`
                  : preview.savings < 0
                    ? "El kit cuesta más que las piezas sueltas."
                    : "Mismo precio que sueltas."}
              </p>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.showOnline} onChange={(e) => setDraft({ ...draft, showOnline: e.target.checked })} />
              Mostrar en la tienda en línea
            </label>
            <p className="text-xs text-muted-foreground">
              La foto, la descripción y el código de barras se ponen en Productos, como en cualquier producto.
            </p>
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" className="h-11" disabled={isPending}>
              {draft.productId ? "Guardar kit" : "Crear kit"}
            </Button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
