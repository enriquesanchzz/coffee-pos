"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateCombo as updateComboAction, updatePromotion as updatePromotionAction } from "@/actions/promotions";
import { filterPillClass } from "@/components/layout/module-classes";
import { SearchField } from "@/components/layout/search-field";
import { useUrlFilters } from "@/components/layout/use-url-filters";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { comboSummary, promotionSummary } from "@/lib/promo-summary";
import type { ComboListItem, ProductOption, PromotionListItem, VariantOption } from "@/lib/promotions";
import { matchesSearch } from "@/lib/search";
import { ComboFormDialog } from "./combo-form-dialog";
import { DescuentosLayout } from "./descuentos-layout";
import { PromotionFormDialog } from "./promotion-form-dialog";

const updateCombo = withActionErrors(updateComboAction);
const updatePromotion = withActionErrors(updatePromotionAction);

type Kind = "PAQUETE" | "DOS_POR_UNO" | "DIA_TEMATICO";
type Item = { key: string; kind: Kind; name: string; summary: string; isActive: boolean; combo?: ComboListItem; promotion?: PromotionListItem };

const KINDS: { kind: Kind; filter: string; label: string; detail: string }[] = [
  { kind: "PAQUETE", filter: "Paquetes", label: "Paquete", detail: "Varios productos juntos por un precio menor." },
  { kind: "DOS_POR_UNO", filter: "2×1", label: "2×1", detail: "Por cada dos iguales se cobra uno." },
  { kind: "DIA_TEMATICO", filter: "Día temático", label: "Día temático", detail: "Un descuento en ciertos productos, los días que elijas." },
];

// Combo y Promotion son dos modelos del schema; aquí se ven como una sola
// lista, primero las encendidas.
export function PromocionesWorkspace({
  combos,
  promotions,
  variants,
  products,
  employeeId,
}: {
  combos: ComboListItem[];
  promotions: PromotionListItem[];
  variants: VariantOption[];
  products: ProductOption[];
  employeeId: string;
}) {
  const router = useRouter();
  const notify = useToast();
  const [filters, setFilters] = useUrlFilters({ q: "", tipo: "" });
  const [choosing, setChoosing] = useState(false);
  // Qué formulario está abierto y con qué (null: uno nuevo).
  const [comboForm, setComboForm] = useState<{ open: boolean; combo: ComboListItem | null }>({ open: false, combo: null });
  const [promotionForm, setPromotionForm] = useState<{ open: boolean; promotion: PromotionListItem | null; category: "DOS_POR_UNO" | "DIA_TEMATICO" }>({
    open: false,
    promotion: null,
    category: "DOS_POR_UNO",
  });
  // Interruptores tocados que todavía no confirma el servidor.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const items = useMemo<Item[]>(
    () =>
      [
        ...combos.map((combo): Item => ({ key: `combo-${combo.id}`, kind: "PAQUETE", name: combo.name, summary: comboSummary(combo), isActive: combo.isActive, combo })),
        ...promotions.map(
          (promotion): Item => ({
            key: `promo-${promotion.id}`,
            kind: promotion.category,
            name: promotion.name,
            summary: promotionSummary(promotion),
            isActive: promotion.isActive,
            promotion,
          })
        ),
      ].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [combos, promotions]
  );
  // Lo que ya llegó del servidor deja de estar pendiente.
  useEffect(() => {
    setPending((prev) => Object.fromEntries(Object.entries(prev).filter(([key, value]) => items.some((i) => i.key === key && i.isActive !== value))));
  }, [items]);
  const query = filters.q.trim();
  const visible = items.filter((item) => (!filters.tipo || item.kind === filters.tipo) && (!query || matchesSearch(query, item.name)));

  function openItem(item: Item) {
    if (item.combo) setComboForm({ open: true, combo: item.combo });
    else if (item.promotion) setPromotionForm({ open: true, promotion: item.promotion, category: item.promotion.category });
  }

  function openNew(kind: Kind) {
    setChoosing(false);
    if (kind === "PAQUETE") setComboForm({ open: true, combo: null });
    else setPromotionForm({ open: true, promotion: null, category: kind });
  }

  function toggle(item: Item, isActive: boolean) {
    setError(null);
    setPending((prev) => ({ ...prev, [item.key]: isActive }));
    startTransition(async () => {
      try {
        if (item.combo) {
          const { id, name, price, items: lines, daysOfWeek, startTime, endTime } = item.combo;
          await updateCombo({ employeeId, comboId: id, name, price, items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })), daysOfWeek, startTime, endTime, isActive });
        } else if (item.promotion) {
          const { id, name, category, variants: lines, daysOfWeek, startTime, endTime, discountType, discountValue } = item.promotion;
          await updatePromotion({
            employeeId,
            promotionId: id,
            name,
            category,
            variantIds: lines.map((v) => v.productVariantId),
            daysOfWeek,
            startTime,
            endTime,
            ...(category === "DIA_TEMATICO" ? { discountType: discountType ?? undefined, discountValue: discountValue ?? undefined } : {}),
            isActive,
          });
        }
        notify(isActive ? `${item.name} ya se aplica al cobrar.` : `${item.name} quedó apagada.`);
        router.refresh();
      } catch (err) {
        setError(`${item.name}: ${err instanceof Error ? err.message : "no se pudo guardar."}`);
        setPending((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== item.key)));
      }
    });
  }

  const group = (title: string, rows: Item[]) =>
    rows.length > 0 && (
      <section aria-label={title}>
        <h2 className="px-1 pb-2 text-base font-semibold">{title}</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
          {rows.map((item) => (
            <li key={item.key} className="flex items-center gap-2 pr-3 hover:bg-muted">
              <button
                type="button"
                onClick={() => openItem(item)}
                className="min-h-16 min-w-0 flex-1 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <span className="block break-words text-base font-semibold leading-6">{item.name}</span>
                <span className="block break-words text-sm text-muted-foreground">{item.summary}</span>
              </button>
              <Switch label={`Aplicar ${item.name}`} checked={pending[item.key] ?? item.isActive} disabled={item.key in pending} onChange={(next) => toggle(item, next)} />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <DescuentosLayout
      action={
        <Button className="min-h-11" aria-label="+ Nueva promoción" onClick={() => setChoosing(true)}>
          <span>
            + Nueva<span className="max-md:hidden"> promoción</span>
          </span>
        </Button>
      }
      header={
        <>
          <SearchField label="Buscar promoción" placeholder="Nombre" value={filters.q} onChange={(q) => setFilters({ q })} />
          <div role="group" aria-label="Tipo de promoción" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
            {[{ kind: "", filter: "Todas" }, ...KINDS].map((k) => (
              <button key={k.kind} type="button" aria-pressed={filters.tipo === k.kind} onClick={() => setFilters({ tipo: k.kind })} className={filterPillClass(filters.tipo === k.kind)}>
                {k.filter}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-5 px-4 pb-6 pt-1 md:px-6">
        {error && <Alert variant="error">{error}</Alert>}
        {group("Se aplican solas al cobrar", visible.filter((i) => i.isActive))}
        {group("Apagadas", visible.filter((i) => !i.isActive))}
        {visible.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-base">
            <p>{items.length === 0 ? "Aún no hay promociones." : "Ninguna promoción coincide."}</p>
            {items.length > 0 && (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setFilters({ q: "", tipo: "" })}>
                Quitar filtros
              </Button>
            )}
          </div>
        )}
      </div>

      <Dialog open={choosing} onOpenChange={setChoosing} title="Nueva promoción">
        <div className="flex flex-col gap-2">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              onClick={() => openNew(k.kind)}
              className="flex min-h-16 flex-col justify-center rounded-2xl border border-border bg-card px-4 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="text-base font-semibold">{k.label}</span>
              <span className="text-sm text-muted-foreground">{k.detail}</span>
            </button>
          ))}
        </div>
      </Dialog>

      <ComboFormDialog
        open={comboForm.open}
        combo={comboForm.combo}
        products={products}
        employeeId={employeeId}
        onOpenChange={(open) => setComboForm((f) => ({ ...f, open }))}
        onSaved={() => router.refresh()}
      />

      <PromotionFormDialog
        open={promotionForm.open}
        promotion={promotionForm.promotion}
        category={promotionForm.category}
        variants={variants}
        employeeId={employeeId}
        onOpenChange={(open) => setPromotionForm((f) => ({ ...f, open }))}
        onSaved={() => router.refresh()}
      />
    </DescuentosLayout>
  );
}
