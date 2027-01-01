import Link from "next/link";
import { getRecentMovements, type IngredientCategoryOption, type InventoryOverviewItem } from "@/lib/inventory";
import { textActionClass } from "@/components/layout/module-classes";
import { BigAmount, Fact, Facts } from "@/components/layout/module-screen";
import { PanelSection } from "@/components/layout/panel-section";
import { formatQuantity, stockStatusLabel } from "@/lib/stock-status";
import { formatShortDateWithYear } from "@/lib/time";
import { unitLabel } from "@/lib/utils";
import { CountPanel } from "./count-form";
import { EditIngredientButton } from "./ingredient-buttons";

const signed = new Intl.NumberFormat("es-MX", { signDisplay: "exceptZero" });

export async function IngredientPanel({
  item,
  categories,
  employeeId,
  selfHref,
}: {
  item: InventoryOverviewItem;
  categories: IngredientCategoryOption[];
  employeeId: string;
  selfHref: string;
}) {
  const movements = await getRecentMovements(item.id);
  const unit = unitLabel(item.baseUnit);

  return (
    <CountPanel
      ingredientId={item.id}
      name={item.name}
      category={item.categoryName}
      unit={unit}
      employeeId={employeeId}
      selfHref={selfHref}
      summary={
        <>
          <BigAmount
            tone={item.isLow ? "alert" : "honey"}
            label="Hay en el sistema"
            value={formatQuantity(item.quantity, unit)}
            note={item.isLow ? stockStatusLabel(item.quantity) : undefined}
            testId="existencia-sistema"
          />
          {(item.storageLocation || item.reorderThreshold !== null || item.purchasePresentationName || item.soldAsExtra) && (
            <Facts>
              {item.storageLocation && <Fact label="Dónde está">{item.storageLocation}</Fact>}
              {item.reorderThreshold !== null && <Fact label="Mínimo">{formatQuantity(item.reorderThreshold, unit)}</Fact>}
              {item.purchasePresentationName && <Fact label="Se compra por">{item.purchasePresentationName}</Fact>}
              {item.soldAsExtra && <Fact label="Extra en caja">{item.extraName || item.name}</Fact>}
            </Facts>
          )}
        </>
      }
    >
      <PanelSection title="Últimos movimientos" testId="ultimos-movimientos">
        {movements.length === 0 ? (
          <p className="text-base text-muted-foreground">Sin movimientos todavía.</p>
        ) : (
          <ul className="-mt-3 divide-y divide-border">
            {movements.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-2.5">
                <span className="min-w-0 break-words">
                  <span className="block text-base">{m.label}</span>
                  <span className="block text-sm text-muted-foreground">{[formatShortDateWithYear(m.createdAt), m.detail].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex-shrink-0 text-base tabular-nums">{signed.format(m.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
      <div className="flex flex-wrap gap-x-5">
        <EditIngredientButton ingredient={item} categories={categories} employeeId={employeeId} />
        <Link href={`/compras/nueva?insumo=${encodeURIComponent(item.id)}`} className={textActionClass}>
          Pedir a proveedor
        </Link>
      </div>
    </CountPanel>
  );
}
