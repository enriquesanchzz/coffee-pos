"use client";

import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { updateStoreSizeGuide as updateStoreSizeGuideAction } from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import type { BusinessSettings } from "@/lib/settings-shared";
import { SIZE_GUIDE_COLUMNS, SIZE_GUIDE_MAX_ROWS, type SizeGuideRow } from "@/lib/store-sheet";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateStoreSizeGuide = withActionErrors(updateStoreSizeGuideAction);
const EMPTY_ROW: SizeGuideRow = { size: "", neck: "", chest: "", back: "", weight: "" };

// Guía de tallas de la tienda: tabla editable que el cliente abre desde la
// ficha de una prenda ("Guía de tallas"). Sin filas, el enlace no aparece.
export function SizeGuideForm({ initial }: { initial: BusinessSettings }) {
  const [rows, setRows] = useSyncedState<SizeGuideRow[]>(initial.storeSizeGuide);
  const update = (i: number, key: keyof SizeGuideRow, value: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));

  return (
    <SettingsCard
      title="Guía de tallas"
      description="La abre el cliente desde las prendas con talla. Escribe las medidas como las tomas tú (ej. 28–32). Sin filas, la tienda no la muestra."
      onSave={() => updateStoreSizeGuide({ rows })}
    >
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                {SIZE_GUIDE_COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className="px-1 py-1 font-medium">
                    {c.label}
                  </th>
                ))}
                <th scope="col">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {SIZE_GUIDE_COLUMNS.map((c) => (
                    <td key={c.key} className="px-1 py-1">
                      <Input
                        aria-label={`${c.label}, fila ${i + 1}`}
                        maxLength={20}
                        className={c.key === "size" ? "h-9 w-20" : "h-9 w-24"}
                        value={row[c.key]}
                        onChange={(e) => update(i, c.key, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="py-1 pl-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar la fila ${i + 1}${row.size ? ` (talla ${row.size})` : ""}`}
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        disabled={rows.length >= SIZE_GUIDE_MAX_ROWS}
        onClick={() => setRows([...rows, { ...EMPTY_ROW }])}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Agregar talla
      </Button>
    </SettingsCard>
  );
}
