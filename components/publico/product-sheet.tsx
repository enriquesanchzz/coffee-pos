"use client";

import { useRef } from "react";
import { Ruler, X } from "lucide-react";
import type { StoreProduct, StoreVariant } from "@/lib/online-store";
import { DOG_SIZES } from "@/lib/store-look";
import {
  chewLevelLabel,
  CHEW_LEVELS,
  conditionLabel,
  measuresLabel,
  SIZE_GUIDE_COLUMNS,
  weightLabel,
  type SizeGuideRow,
} from "@/lib/store-sheet";

const isGarment = (product: StoreProduct) =>
  product.variants.some((v) => v.size || measuresLabel(v) || weightLabel(v)) || product.breedExamples.length > 0;

// ¿Hay con qué contestar "¿Le queda?"?
export function hasFitData(product: StoreProduct, variant: StoreVariant) {
  return !!(
    variant.size ||
    measuresLabel(variant) ||
    weightLabel(variant) ||
    product.breedExamples.length ||
    product.dogSizes.length ||
    chewLevelLabel(product.chewLevel)
  );
}

export function hasSheetData(product: StoreProduct, variant: StoreVariant, sizeGuide: SizeGuideRow[]) {
  return (
    hasFitData(product, variant) || !!product.brand || !!conditionLabel(product.condition) || (isGarment(product) && sizeGuide.length > 0)
  );
}

// Ficha del producto, arriba de la descripción: los datos que el cliente
// busca antes de leer (lib/store-sheet.ts). Solo salen las líneas con dato;
// sin ninguna, no se pinta nada. Las medidas y la talla son de la opción
// elegida.
export function ProductSheet({
  product,
  variant,
  sizeGuide,
  morePoints,
}: {
  product: StoreProduct;
  variant: StoreVariant;
  sizeGuide: SizeGuideRow[];
  // Los puntos que no cupieron arriba.
  morePoints: string[];
}) {
  const size = variant.size;
  const measures = measuresLabel(variant);
  const weight = weightLabel(variant);
  const condition = conditionLabel(product.condition);
  const chew = chewLevelLabel(product.chewLevel);
  const chewHint = CHEW_LEVELS.find((c) => c.value === product.chewLevel)?.hint;
  const dogSizes = DOG_SIZES.filter((d) => product.dogSizes.includes(d.value)).map((d) => d.label);

  const rows: { label: string; value: React.ReactNode }[] = [];
  if (product.brand) rows.push({ label: "Marca", value: product.brand });
  if (size) rows.push({ label: "Talla", value: size });
  if (measures) rows.push({ label: "Medidas", value: measures });
  if (weight) rows.push({ label: "Peso recomendado", value: weight });
  if (product.breedExamples.length) rows.push({ label: "Le queda a", value: product.breedExamples.join(", ") });
  if (condition)
    rows.push({
      label: "Estado",
      value: (
        <>
          {condition}
          {product.conditionNote && <span className="block font-normal text-pdp-text-2">{product.conditionNote}</span>}
        </>
      ),
    });
  if (dogSizes.length) rows.push({ label: "Tamaño de perro", value: dogSizes.join(", ") });
  if (chew)
    rows.push({
      label: "Mordida",
      value: (
        <>
          {chew}
          {chewHint && <span className="block font-normal text-pdp-text-2">{chewHint}</span>}
        </>
      ),
    });

  const showGuide = isGarment(product) && sizeGuide.length > 0;
  if (rows.length === 0 && morePoints.length === 0 && !showGuide) return null;

  return (
    <section aria-label="Ficha del producto" className="flex flex-col gap-3">
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-pdp-text-2">{r.label}</dt>
              <dd className="break-words font-medium">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {morePoints.length > 0 && (
        <ul className={rows.length > 0 ? "flex flex-col gap-1.5 border-t border-pdp-border pt-3" : "flex flex-col gap-1.5"}>
          {morePoints.map((point) => (
            <li key={point} className="flex gap-2">
              <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-pdp-caramel-dark" />
              <span className="min-w-0 break-words">{point}</span>
            </li>
          ))}
        </ul>
      )}
      {showGuide && <SizeGuideButton rows={sizeGuide} current={variant.size} />}
    </section>
  );
}

// "Guía de tallas": <dialog> nativo (atrapa el foco, cierra con Escape y
// al tocar fuera) con la tabla de Configuración → Sitio web.
function SizeGuideButton({ rows, current }: { rows: SizeGuideRow[]; current: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const columns = SIZE_GUIDE_COLUMNS.filter((c) => c.key === "size" || rows.some((r) => r[c.key]));
  const isCurrent = (row: SizeGuideRow) => !!current && row.size.trim().toUpperCase() === current.toUpperCase();

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-pdp-ink px-4 text-sm font-semibold text-pdp-ink hover:bg-pdp-bg"
      >
        <Ruler className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Guía de tallas
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="guia-tallas-titulo"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="pdp pdp-light w-[min(32rem,calc(100vw-2rem))] max-w-none rounded-[24px] bg-pdp-surface p-0 text-pdp-ink backdrop:bg-black/40"
      >
        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="guia-tallas-titulo" className="text-lg font-semibold">
              Guía de tallas
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Cerrar guía de tallas"
              className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-pdp-bg"
            >
              <X className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <p className="text-sm text-pdp-text-2">
            Mide a tu perro: el cuello donde va el collar, el pecho por la parte más ancha y el lomo de la base del cuello al
            inicio de la cola. Medidas en cm; peso del perro en kg.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-pdp-border">
                  {columns.map((c) => (
                    <th key={c.key} scope="col" className="whitespace-nowrap px-1.5 py-2 font-semibold first:pl-0">
                      {c.label.replace(/\s*\(.*\)$/, "")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className={isCurrent(row) ? "bg-pdp-honey" : "border-b border-pdp-border last:border-0"}>
                    {columns.map((c) =>
                      c.key === "size" ? (
                        <th key={c.key} scope="row" className="px-1.5 py-2 font-semibold first:pl-0">
                          {row.size}
                          {isCurrent(row) && <span className="sr-only"> (la de esta prenda)</span>}
                        </th>
                      ) : (
                        <td key={c.key} className="whitespace-nowrap px-1.5 py-2">
                          {row[c.key] || "—"}
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </dialog>
    </>
  );
}
