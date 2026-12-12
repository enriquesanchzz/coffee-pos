"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CatalogCategory, CatalogProduct, ExtraIngredientOption } from "@/lib/catalog";
import { useBarcodeScanner } from "./use-barcode-scanner";
import { useToast } from "@/components/ui/toast";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList, FileText, ShoppingBag, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CatalogBrowser } from "./catalog-browser";
import { CartPanel } from "./cart-panel";
import { ProductDialog } from "./product-dialog";
import { OpenTabsDialog } from "./open-tabs-dialog";
import { OrderBar } from "./order-bar";
import { SaleIdentifyDialog } from "./sale-identify-dialog";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { useIsTabletUp } from "./use-is-tablet-up";
import { useCartStore } from "./cart-store";
import { variantLabel } from "@/lib/variant-label";
import { getTabDetail as getTabDetailAction, listOpenTabs as listOpenTabsAction, type OpenTabDetail } from "@/actions/pos";
import { CashMovementDialog } from "@/components/caja/cash-movement-dialog";
import { withActionErrors } from "@/lib/action-result";
import { useOrderCustomerStore } from "./order-customer-store";
import {
  getOnlineOrderCounts as getOnlineOrderCountsAction,
  loadOnlineOrderForPos as loadOnlineOrderForPosAction,
} from "@/actions/online-orders";
import { cn, formatCurrency, posAccentClass } from "@/lib/utils";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const getTabDetail = withActionErrors(getTabDetailAction);
const listOpenTabs = withActionErrors(listOpenTabsAction);
const getOnlineOrderCounts = withActionErrors(getOnlineOrderCountsAction);
const loadOnlineOrderForPos = withActionErrors(loadOnlineOrderForPosAction);

export function PosWorkspace({
  catalog,
  topSellerIds = [],
  branchId,
  shiftId,
  shiftInfo,
  employee,
  extraIngredientOptions,
  allergenSuggestions,
  locked = false,
}: {
  catalog: CatalogCategory[];
  // "Más vendidos" arriba del catálogo (lib/catalog.ts getTopSellerProductIds).
  topSellerIds?: string[];
  branchId: string;
  shiftId: string;
  // Quién abrió la caja y si el turno ya rebasó el aviso (app/pos/page.tsx).
  shiftInfo: { cashierName: string; openedAtLabel: string; hoursOpen: number; overdue: boolean };
  employee: { id: string; name: string };
  extraIngredientOptions: ExtraIngredientOption[];
  allergenSuggestions: string[];
  // PIN por venta: la venta anterior terminó y falta identificar quién
  // atiende la siguiente (lib/session.ts needsPosIdentification).
  locked?: boolean;
}) {
  // Lo que contiene cada variante (de su producto), para la alerta de
  // alergias del carrito.
  const allergensByVariant = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const category of catalog) {
      for (const product of category.products) {
        if (product.allergenTags.length === 0) continue;
        for (const variant of product.variants) map[variant.id] = product.allergenTags;
      }
    }
    return map;
  }, [catalog]);
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null);
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [openTabsDialogOpen, setOpenTabsDialogOpen] = useState(false);
  const [activeTabSummary, setActiveTabSummary] = useState<OpenTabDetail | null>(null);
  // Cuántas mesas hay abiertas ahora mismo — para que no se le olvide al
  // cajero que hay cuentas sin cobrar (QA de octubre 2026). Se refresca al
  // montar, al dejar/agregar a una cuenta y al cerrar el diálogo.
  const [openTabsCount, setOpenTabsCount] = useState(0);

  function refreshOpenTabsCount() {
    listOpenTabs(branchId)
      .then((tabs) => setOpenTabsCount(tabs.length))
      .catch(() => {});
  }

  useEffect(() => {
    refreshOpenTabsCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);
  const addLine = useCartStore((s) => s.addLine);
  const activeTabId = useCartStore((s) => s.activeTabId);
  const hasLines = useCartStore((s) => s.lines.length > 0);
  const itemCount = useCartStore((s) => s.lines.reduce((sum, l) => sum + l.quantity, 0));
  const cartSubtotal = useCartStore((s) => s.subtotal());
  // Celular (< md): la cuenta vive en una hoja inferior que se abre desde
  // la barra fija "Ver cuenta" (QA-005); en tablet/escritorio es columna.
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const isTabletUp = useIsTabletUp();
  const { pinLockMinutes } = useBusinessSettings();
  // El aviso de la venta recién cobrada (cambio a entregar, ticket) se ve
  // primero; al cerrarlo aparece "¿Quién atiende?".
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  // Cada incremento le pide a la cuenta cerrar el resultado de la venta.
  const [closeConfirmationSignal, setCloseConfirmationSignal] = useState(0);

  // Escanear el código de barras de una variante la agrega a la cuenta
  // (Pet Shop, ver ProductVariant.barcode). Si pide elegir opciones, abre el
  // producto como si se tocara.
  const [catalogQuery, setCatalogQuery] = useState("");
  const notify = useToast();
  const variantsByBarcode = useMemo(() => {
    const map = new Map<string, { product: CatalogProduct; variant: CatalogProduct["variants"][number] }>();
    for (const category of catalog) {
      for (const product of category.products) {
        for (const variant of product.variants) {
          if (variant.barcode) map.set(variant.barcode.toUpperCase(), { product, variant });
        }
      }
    }
    return map;
  }, [catalog]);
  useBarcodeScanner((code) => {
    const match = variantsByBarcode.get(code.toUpperCase());
    setCatalogQuery("");
    if (!match) {
      notify(`No hay ningún producto con el código ${code}.`, "error");
      return true;
    }
    if (confirmationOpen) {
      setCloseConfirmationSignal((n) => n + 1);
      if (locked) return true;
    }
    const { product, variant } = match;
    if (variant.modifierGroups.some((g) => g.isRequired)) {
      setSelectedProduct(product);
      setProductDialogOpen(true);
      return true;
    }
    addLine({
      productVariantId: variant.id,
      productName: product.name,
      variantName: variantLabel(variant.name, variant.temperature),
      imageUrl: product.imageUrl,
      unitBasePrice: variant.price,
      modifiers: [],
      extraIngredients: [],
      notes: "",
    });
    notify(`${product.name} · ${variant.name} agregado.`);
    return true;
  }, !locked || confirmationOpen, (code) => variantsByBarcode.has(code));

  useEffect(() => {
    if (!mobileCartOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileCartOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileCartOpen]);

  // Recupera el carrito guardado (ver cart-store.ts) y lo descarta si era
  // de otro empleado o de otro turno.
  const [cartReady, setCartReady] = useState(false);
  useEffect(() => {
    const ownerKey = `${employee.id}:${shiftId}`;
    Promise.resolve(useCartStore.persist.rehydrate()).then(() => {
      useCartStore.getState().claimCart(ownerKey);
      setCartReady(true);
    });
  }, [employee.id, shiftId]);

  // Pedidos en línea (lib/online-store.ts): aviso con los nuevos (cada 30 s)
  // y "Cobrar en caja" desde /pedidos abre /pos?pedido=<id>, que carga el
  // pedido en la comanda con su cliente.
  const router = useRouter();
  const searchParams = useSearchParams();
  const onlineOrder = useCartStore((s) => s.onlineOrder);
  const [onlineCounts, setOnlineCounts] = useState<{ nuevos: number; abiertos: number } | null>(null);
  const lastNuevos = useRef<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const counts = await getOnlineOrderCounts({ employeeId: employee.id });
        if (cancelled) return;
        if (lastNuevos.current !== null && counts.nuevos > lastNuevos.current) {
          notify(counts.nuevos - lastNuevos.current === 1 ? "Llegó un pedido en línea." : "Llegaron pedidos en línea.");
        }
        lastNuevos.current = counts.nuevos;
        setOnlineCounts(counts);
      } catch {
        // Sin conexión: se reintenta en la siguiente vuelta.
      }
    }
    void poll();
    const timer = setInterval(poll, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [employee.id, notify]);

  const orderToLoad = searchParams.get("pedido");
  useEffect(() => {
    if (!cartReady || !orderToLoad || locked) return;
    router.replace("/pos");
    const cart = useCartStore.getState();
    if (cart.onlineOrder?.id === orderToLoad) return;
    if (cart.lines.length > 0 || cart.activeTabId) {
      notify("Termina o deja en espera la cuenta actual antes de cobrar el pedido en línea.");
      return;
    }
    loadOnlineOrderForPos({ employeeId: employee.id, orderId: orderToLoad })
      .then(({ order, lines, customer }) => {
        const store = useCartStore.getState();
        store.clear();
        store.setActiveTabId(null);
        store.setOrderType(order.fulfillment === "ENVIO" ? "DOMICILIO" : "PARA_LLEVAR");
        for (const line of lines) {
          store.addLine({ ...line, modifiers: [], extraIngredients: [], notes: "" });
        }
        store.setOnlineOrder({ id: order.id, folio: order.folio });
        const orderCustomer = useOrderCustomerStore.getState();
        orderCustomer.setSelectedCustomer(customer);
        orderCustomer.setDomicilioAddress(order.address ?? customer?.address ?? "");
        orderCustomer.setDomicilioOrigen("WEB");
        notify(`Pedido ${order.folio} cargado en la cuenta.`);
      })
      .catch((err) => notify(err instanceof Error ? err.message : "No se pudo cargar el pedido."));
  }, [cartReady, orderToLoad, locked, employee.id, router, notify]);

  // Aviso del navegador antes de cerrar/recargar con una orden a medias.
  useEffect(() => {
    if (!hasLines) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasLines]);


  // Cuenta abierta retomada (ver open-tabs-dialog.tsx) — se recarga su
  // resumen cada vez que cambia el id activo, o después de agregarle una
  // ronda (onTabChanged en CartPanel llama refreshActiveTab de nuevo).
  useEffect(() => {
    if (!activeTabId) {
      setActiveTabSummary(null);
      return;
    }
    // Una respuesta lenta de una cuenta que ya se dejó no debe pisar a la
    // actual (traería a su cliente).
    let cancelled = false;
    getTabDetail(activeTabId)
      .then((detail) => {
        if (!cancelled) setActiveTabSummary(detail);
      })
      .catch(() => {
        if (cancelled) return;
        // La cuenta ya no existe o se cobró en otra caja (p. ej. al
        // recuperar un carrito guardado): se vuelve a una venta normal.
        setActiveTabSummary(null);
        useCartStore.getState().setActiveTabId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTabId]);

  // Botones de caja de la barra superior. Retiro/ingreso y Apertura, poco
  // frecuentes, quedan solo con ícono salvo en pantallas muy anchas (2xl,
  // auditoría UX-08); "Cuentas en espera" se acorta a "En espera".
  const posActions = (
    <>
          {onlineOrder && (
            <span className="inline-flex h-11 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-medium">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              Pedido {onlineOrder.folio}
            </span>
          )}
          <Link
            href="/pedidos"
            aria-label={`Pedidos en línea${onlineCounts?.nuevos ? ` (${onlineCounts.nuevos} nuevos)` : ""}`}
            className={buttonVariants({ variant: "outline", className: "h-11 px-3" })}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="hidden xl:inline">Pedidos</span>
            {!!onlineCounts?.nuevos && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                {onlineCounts.nuevos}
              </span>
            )}
          </Link>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-3"
            onClick={() => setOpenTabsDialogOpen(true)}
            aria-label={`Cuentas en espera${openTabsCount > 0 ? ` (${openTabsCount})` : ""}`}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span className="2xl:hidden">En espera</span>
            <span className="hidden 2xl:inline">Cuentas en espera</span>
            {openTabsCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                {openTabsCount}
              </span>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-3"
            onClick={() => setMovementOpen(true)}
            aria-label="Retiro/ingreso"
            title="Movimiento de caja (retiro o ingreso de efectivo)"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span className="hidden 2xl:inline">Retiro/ingreso</span>
          </Button>
          <Link
            href={`/caja/turno/${shiftId}/apertura`}
            target="_blank"
            aria-label="Apertura (abre en otra pestaña)"
            title="Comprobante de apertura del turno (abre en otra pestaña)"
            className={buttonVariants({ variant: "outline", className: "h-11 px-3" })}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span className="hidden 2xl:inline">Apertura</span>
          </Link>
    </>
  );

  return (
    // Celular: catálogo a pantalla completa + barra "Ver cuenta" que abre
    // la hoja inferior. Tablet: cuenta a 360px; pantallas más anchas
    // 400/440px — el cobro (pago dividido, propinas) necesita espacio. El
    // drawer de ProductDialog se alinea a ese ancho (components/ui/dialog).
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_360px] md:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]">
      <div className="flex h-full min-w-0 flex-col">
        {/* Barra de la orden: en tablet/escritorio, tipo de orden, mesa y
            cliente viven aquí (antes llenaban la cabecera de la cuenta y
            dejaban poco espacio a los productos); en celular siguen en la
            hoja de la cuenta. Retiro/ingreso y Apertura, poco frecuentes,
            quedan solo con ícono hasta xl. */}
        <div className="border-b border-border px-3 py-2 sm:px-5">
          {isTabletUp ? (
            <OrderBar
              variant="bar"
              employeeId={employee.id}
              allergenSuggestions={allergenSuggestions}
              actions={posActions}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">{posActions}</div>
          )}
        </div>
        {shiftInfo.overdue && (
          <div
            role="status"
            data-testid="aviso-turno-abierto"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 sm:px-5 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <TriangleAlert className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              La caja está abierta desde el {shiftInfo.openedAtLabel} (
              {shiftInfo.hoursOpen >= 48
                ? `${Math.floor(shiftInfo.hoursOpen / 24)} días`
                : `${shiftInfo.hoursOpen} horas`}
              ), la abrió <strong>{shiftInfo.cashierName}</strong>. Haz el corte y abre un turno nuevo.
            </span>
            <Link href="/caja" className="inline-flex min-h-11 items-center font-medium underline">
              Ir a Caja
            </Link>
          </div>
        )}
        <div className="flex-1 overflow-hidden">
          <CatalogBrowser
            catalog={catalog}
            topSellerIds={topSellerIds}
            query={catalogQuery}
            onQueryChange={setCatalogQuery}
            onSelectProduct={(product) => {
              // Tocar un producto con el resultado de la venta anterior a la
              // vista empieza la siguiente: se cierra el resultado (como
              // "Nueva venta"). Con PIN por venta pendiente, primero se
              // pregunta quién atiende — el producto no se abre todavía.
              if (confirmationOpen) {
                setCloseConfirmationSignal((n) => n + 1);
                if (locked) return;
              }
              setSelectedProduct(product);
              setProductDialogOpen(true);
            }}
          />
        </div>
      </div>

      <div className="border-t border-border bg-background p-2 md:hidden">
        <button
          type="button"
          aria-expanded={mobileCartOpen}
          aria-controls="cuenta"
          onClick={() => setMobileCartOpen(true)}
          className={cn("flex min-h-12 w-full items-center justify-between rounded-md px-4 text-sm font-medium", posAccentClass)}
        >
          <span>
            Ver cuenta{itemCount > 0 && ` · ${itemCount} producto${itemCount === 1 ? "" : "s"}`}
            {activeTabId && " · cuenta abierta"}
          </span>
          <span className="text-base font-semibold">{formatCurrency(cartSubtotal)}</span>
        </button>
      </div>

      {mobileCartOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileCartOpen(false)}
        />
      )}
      <section
        id="cuenta"
        aria-label="Cuenta"
        className={cn(
          "min-h-0 md:static md:z-auto md:block md:h-full md:rounded-none md:shadow-none",
          mobileCartOpen
            ? "fixed inset-x-0 bottom-0 z-40 flex h-[88dvh] flex-col overflow-hidden rounded-t-2xl bg-background shadow-2xl"
            : "hidden"
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2 md:hidden">
          <p className="font-semibold">Cuenta</p>
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="min-h-11 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted"
          >
            Seguir agregando
          </button>
        </div>
        <div className="min-h-0 flex-1 md:h-full">
          <CartPanel
            branchId={branchId}
            shiftId={shiftId}
            employeeId={employee.id}
            employeeName={employee.name}
            cashierName={shiftInfo.cashierName}
            allergensByVariant={allergensByVariant}
            allergenSuggestions={allergenSuggestions}
            activeTabSummary={activeTabSummary}
            onConfirmationOpenChange={setConfirmationOpen}
            closeConfirmationSignal={closeConfirmationSignal}
            onTabChanged={() => {
              // Se lee el id activo del store al momento (no del render):
              // tras "Agregar a la cuenta" el panel ya lo limpió, y usar el
              // valor viejo volvía a mostrar la cuenta como si siguiera activa.
              const currentId = useCartStore.getState().activeTabId;
              if (currentId) {
                getTabDetail(currentId)
                  .then((detail) => {
                    if (useCartStore.getState().activeTabId === currentId) setActiveTabSummary(detail);
                  })
                  .catch(() => setActiveTabSummary(null));
              } else {
                setActiveTabSummary(null);
              }
              refreshOpenTabsCount();
            }}
          />
        </div>
      </section>

      <ProductDialog
        product={selectedProduct}
        open={productDialogOpen}
        onOpenChange={setProductDialogOpen}
        extraIngredientOptions={extraIngredientOptions}
        onAdd={addLine}
      />

      <OpenTabsDialog
        open={openTabsDialogOpen}
        onOpenChange={(next) => {
          setOpenTabsDialogOpen(next);
          if (!next) refreshOpenTabsCount();
        }}
        branchId={branchId}
      />

      <CashMovementDialog
        open={movementOpen}
        onOpenChange={setMovementOpen}
        shiftId={shiftId}
        employeeId={employee.id}
      />

      {locked && !confirmationOpen && (
        // PIN por venta: popup sobre el POS hasta que alguien se identifica.
        <SaleIdentifyDialog lockMinutes={pinLockMinutes} />
      )}
    </div>
  );
}
