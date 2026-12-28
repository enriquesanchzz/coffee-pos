"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Barcode, MapPin, PackagePlus, Printer } from "lucide-react";
import type { RecipeOverviewVariant } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { zonedDateKey } from "@/lib/time";
import { formatExpiry, lotStatus } from "@/lib/pet-expiry";
import { LABEL_SIZES, labelsHref } from "@/lib/label-sizes";
import {
  addVariantStock as addVariantStockAction,
  generateVariantBarcode as generateVariantBarcodeAction,
  setVariantBarcode as setVariantBarcodeAction,
  setVariantStockSettings as setVariantStockSettingsAction,
} from "@/actions/pet-shop";
import { LOT_NUMBER_MAX, STORAGE_LOCATION_MAX } from "@/lib/stock-item-settings-shared";

const addVariantStock = withActionErrors(addVariantStockAction);
const generateVariantBarcode = withActionErrors(generateVariantBarcodeAction);
const setVariantBarcode = withActionErrors(setVariantBarcodeAction);
const setVariantStockSettings = withActionErrors(setVariantStockSettingsAction);

// Pet Shop: código de barras, etiquetas, existencias y entradas de una
// variante (ver lib/pet-stock.ts). Va arriba del formulario de la variante.
export function PetVariantPanel({
  employeeId,
  variant,
  tracksExpiration,
}: {
  employeeId: string;
  variant: RecipeOverviewVariant;
  tracksExpiration: boolean;
}) {
  const router = useRouter();
  const notify = useToast();
  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => setTodayKey(zonedDateKey(new Date())), []);

  const [barcode, setBarcode] = useState(variant.barcode ?? "");
  useEffect(() => setBarcode(variant.barcode ?? ""), [variant.barcode]);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [isSavingCode, startSavingCode] = useTransition();

  const [labelSize, setLabelSize] = useState<string>(LABEL_SIZES[0].value);

  const [quantity, setQuantity] = useState("");
  const [expiration, setExpiration] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [note, setNote] = useState("");
  const [stockError, setStockError] = useState<string | null>(null);
  const [isAdding, startAdding] = useTransition();

  const savedAlert = variant.stock?.lowStockAlert == null ? "" : String(variant.stock.lowStockAlert);
  const savedLocation = variant.stock?.storageLocation ?? "";
  const [lowStockAlert, setLowStockAlert] = useState(savedAlert);
  const [storageLocation, setStorageLocation] = useState(savedLocation);
  // El panel sigue montado al cambiar de variante: resincronizar.
  useEffect(() => setLowStockAlert(savedAlert), [savedAlert, variant.id]);
  useEffect(() => setStorageLocation(savedLocation), [savedLocation, variant.id]);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [isSavingSettings, startSavingSettings] = useTransition();
  const settingsChanged = lowStockAlert.trim() !== savedAlert || storageLocation.replace(/\s+/g, " ").trim() !== savedLocation;

  function handleSaveSettings() {
    setSettingsError(null);
    startSavingSettings(async () => {
      try {
        await setVariantStockSettings({ employeeId, variantId: variant.id, lowStockAlert, storageLocation });
        notify("Alerta y ubicación guardadas.");
        router.refresh();
      } catch (err) {
        setSettingsError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  function runCode(task: () => Promise<{ barcode: string | null }>, ok: string) {
    setBarcodeError(null);
    startSavingCode(async () => {
      try {
        const result = await task();
        setBarcode(result.barcode ?? "");
        notify(ok);
        router.refresh();
      } catch (err) {
        setBarcodeError(err instanceof Error ? err.message : "No se pudo guardar el código.");
      }
    });
  }

  function handleAddStock() {
    setStockError(null);
    startAdding(async () => {
      try {
        await addVariantStock({
          employeeId,
          variantId: variant.id,
          quantity: Number(quantity),
          expirationDate: expiration || undefined,
          lotNumber: tracksExpiration ? lotNumber : undefined,
          note,
        });
        notify(`${quantity} ${Number(quantity) === 1 ? "pieza agregada" : "piezas agregadas"}.`);
        setQuantity("");
        setExpiration("");
        setLotNumber("");
        setNote("");
        router.refresh();
      } catch (err) {
        setStockError(err instanceof Error ? err.message : "No se pudieron agregar las existencias.");
      }
    });
  }

  const stock = variant.stock;
  const codeChanged = barcode.trim() !== (variant.barcode ?? "");

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Barcode className="h-5 w-5" aria-hidden="true" />
            Código de barras
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Escanea o escribe el código del empaque. Si no trae, genera uno interno para imprimir su etiqueta.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (codeChanged) runCode(() => setVariantBarcode({ employeeId, variantId: variant.id, barcode }), "Código guardado.");
            }}
          >
            <div className="flex min-w-48 flex-1 flex-col gap-1">
              <Label htmlFor="variant-barcode">Código</Label>
              <Input
                id="variant-barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Escanea o escribe el código"
                autoComplete="off"
                className="h-11 font-mono"
              />
            </div>
            <Button type="submit" variant="outline" className="h-11" disabled={isSavingCode || !codeChanged}>
              Guardar
            </Button>
            {/* Solo sin código: reemplazar uno existente (del fabricante o ya
                impreso en etiquetas) por accidente las dejaría sin servir. Para
                cambiarlo, se borra el campo y se guarda. */}
            {!variant.barcode && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={isSavingCode}
                onClick={() => runCode(() => generateVariantBarcode({ employeeId, variantId: variant.id }), "Código interno generado.")}
              >
                Generar código interno
              </Button>
            )}
          </form>
          {barcodeError && <Alert variant="error">{barcodeError}</Alert>}

          {variant.barcode && (
            <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="label-size">Tamaño</Label>
                <Select id="label-size" value={labelSize} onChange={(e) => setLabelSize(e.target.value)} className="h-11">
                  {LABEL_SIZES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
              <a
                // A demanda: una etiqueta de esta variante por clic.
                href={labelsHref([{ variantId: variant.id, count: 1 }], labelSize)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ className: "h-11" })}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Imprimir etiqueta
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {stock && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5" aria-hidden="true" />
              Existencias
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Se descuentan al vender y regresan al anular. Las órdenes de compra se reciben en Compras; aquí, entradas sin
              orden.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="text-3xl font-bold tabular-nums">
                {stock.onHand} <span className="text-base font-medium text-muted-foreground">{stock.onHand === 1 ? "pieza" : "piezas"}</span>
              </p>
              {stock.lowStockAlert != null && stock.onHand <= stock.lowStockAlert && <Badge variant="warning">Stock bajo</Badge>}
              {stock.storageLocation && (
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {stock.storageLocation}
                </span>
              )}
            </div>

            <form
              className="flex flex-col gap-3 border-t border-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (settingsChanged) handleSaveSettings();
              }}
            >
              <p className="text-sm font-semibold">Alerta y ubicación</p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex w-44 flex-col gap-1">
                  <Label htmlFor="variant-low-stock">Avisar cuando queden</Label>
                  <Input
                    id="variant-low-stock"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="Sin alerta"
                    value={lowStockAlert}
                    onChange={(e) => setLowStockAlert(e.target.value)}
                    className="h-11"
                  />
                </div>
                <div className="flex min-w-48 flex-1 flex-col gap-1">
                  <Label htmlFor="variant-location">Ubicación en almacén</Label>
                  <Input
                    id="variant-location"
                    maxLength={STORAGE_LOCATION_MAX}
                    placeholder="ej. Estante B2"
                    value={storageLocation}
                    onChange={(e) => setStorageLocation(e.target.value)}
                    className="h-11"
                  />
                </div>
                <Button type="submit" variant="outline" className="h-11" disabled={isSavingSettings || !settingsChanged}>
                  Guardar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Con existencias en o por debajo de la alerta, sale como stock bajo en Inventario y en Administración.</p>
              {settingsError && <Alert variant="error">{settingsError}</Alert>}
            </form>
            {tracksExpiration && stock.lots.length > 0 && todayKey && (
              <ul className="flex flex-col gap-1 text-sm">
                {stock.lots.map((lot) => {
                  const status = lotStatus(lot.date, todayKey);
                  return (
                    <li key={`${lot.date ?? "sin-fecha"}|${lot.lotNumber ?? ""}`} className="flex items-center justify-between gap-2">
                      <span>
                        {lot.quantity} {lot.quantity === 1 ? "pieza" : "piezas"} ·{" "}
                        {lot.lotNumber ? `lote ${lot.lotNumber} · ` : ""}
                        {lot.date ? `caduca ${formatExpiry(lot.date)}` : "sin fecha de caducidad"}
                      </span>
                      {status === "vencido" && <Badge variant="destructive">Vencido</Badge>}
                      {status === "pronto" && <Badge variant="warning">Por caducar</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}

            <form
              className="flex flex-col gap-3 border-t border-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                handleAddStock();
              }}
            >
              <p className="text-sm font-semibold">Agregar existencias</p>
              <div className="flex flex-wrap gap-2">
                <div className="flex w-28 flex-col gap-1">
                  <Label htmlFor="stock-quantity">Piezas</Label>
                  <Input
                    id="stock-quantity"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="h-11"
                  />
                </div>
                {tracksExpiration && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="stock-expiration">Caducidad (obligatoria)</Label>
                    <Input
                      id="stock-expiration"
                      type="date"
                      value={expiration}
                      onChange={(e) => setExpiration(e.target.value)}
                      className="h-11"
                    />
                  </div>
                )}
                {tracksExpiration && (
                  <div className="flex w-36 flex-col gap-1">
                    <Label htmlFor="stock-lot">Lote (opcional)</Label>
                    <Input
                      id="stock-lot"
                      maxLength={LOT_NUMBER_MAX}
                      autoComplete="off"
                      value={lotNumber}
                      onChange={(e) => setLotNumber(e.target.value)}
                      className="h-11"
                    />
                  </div>
                )}
                <div className="flex min-w-40 flex-1 flex-col gap-1">
                  <Label htmlFor="stock-note">Nota (opcional)</Label>
                  <Input id="stock-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Proveedor, factura…" className="h-11" />
                </div>
              </div>
              {stockError && <Alert variant="error">{stockError}</Alert>}
              <Button
                type="submit"
                className="w-fit"
                disabled={isAdding || !(Number(quantity) > 0) || (tracksExpiration && !expiration)}
              >
                {isAdding ? "Guardando…" : "Agregar existencias"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
