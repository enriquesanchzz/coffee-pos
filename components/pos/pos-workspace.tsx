"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CatalogCategory, CatalogProduct, ExtraIngredientOption } from "@/lib/catalog";
import { useBarcodeScanner } from "./use-barcode-scanner";
import { useToast } from "@/components/ui/toast";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList, FileText, ShoppingBag, TriangleAlert, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CatalogBrowser } from "./catalog-browser";
import { CartPanel } from "./cart-panel";
import { ProductDialog } from "./product-dialog";
import { OpenTabsDialog } from "./open-tabs-dialog";
import { OrderBar } from "./order-bar";
import { SaleIdentifyDialog } from "./sale-identify-dialog";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { useIsTabletUp } from "./use-is-tablet-up";
import { lineSignature, useCartStore } from "./cart-store";
import { variantLabel } from "@/lib/variant-label";
import { isQuickAddProduct, isTypingTarget } from "@/lib/pos-quick";
import { getTabDetail as getTabDetailAction, listOpenTabs as listOpenTabsAction, type OpenTabDetail } from "@/actions/pos";
import { CashMovementDialog } from "@/components/caja/cash-movement-dialog";
import { withActionErrors } from "@/lib/action-result";
import { useOrderCustomerStore } from "./order-customer-store";
import { loadOnlineOrderForPos as loadOnlineOrderForPosAction } from "@/actions/online-orders";
import { useOnlineOrders } from "@/components/layout/online-orders-context";
import { newOrdersLabel } from "@/lib/online-orders-alert";
import { OnlineOrdersPanel } from "./online-orders-panel";
import { cn, formatCurrency, posAccentClass } from "@/lib/utils";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const getTabDetail = withActionErrors(getTabDetailAction);
const listOpenTabs = withActionErrors(listOpenTabsAction);
const loadOnlineOrderForPos = withActionErrors(loadOnlineOrderForPosAction);

// Contador de los botones de caja: burbuja sobre el ícono (los botones van
// solo con ícono hasta 2xl para que la barra quepa en una fila); con texto,
// junto a él.
const COUNT_BADGE =
  "absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground 2xl:static";

// Botón visible y habilitado marcado con data-shortcut (F2 = "cobrar": el
// Cobrar del carrito o el del cobro; Esc = "cerrar": Atrás del cobro).
function shortcutButton(name: string): HTMLButtonElement | null {
  const buttons = document.querySelectorAll<HTMLButtonElement>(`[data-shortcut="${name}"]`);
  for (const button of Array.from(buttons)) {
    if (!button.disabled && button.getClientRects().length > 0) return button;
  }
  return null;
}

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
  const { pinLockMinutes, requirePinPerSale } = useBusinessSettings();
  // Con PIN por venta, cerrar el resultado de una venta deja el POS por
  // identificar. `locked` llega del servidor un momento después de cobrar;
  // no se espera a él para no abrir un producto en ese intervalo.
  const needsIdentification = locked || requirePinPerSale;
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
      if (needsIdentification) return true;
    }
    const { product, variant } = match;
    if (variant.modifierGroups.some((g) => g.isRequired)) {
      setSelectedProduct(product);
      setProductDialogOpen(true);
      return true;
    }
    addDirect(product, variant);
    return true;
  }, !locked || confirmationOpen, (code) => variantsByBarcode.has(code));

  // Agrega sin abrir el diálogo (escáner o producto de tienda de un toque),
  // con "Deshacer" por si fue un toque de más: quita solo esa pieza.
  function addDirect(product: CatalogProduct, variant: CatalogProduct["variants"][number]) {
    const input = {
      productVariantId: variant.id,
      productName: product.name,
      variantName: variantLabel(variant.name, variant.temperature),
      imageUrl: product.imageUrl,
      unitBasePrice: variant.price,
      modifiers: [],
      extraIngredients: [],
      notes: "",
      businessUnit: product.businessUnit,
      maxQuantity: variant.stock,
    };
    const isSame = (l: { productVariantId: string; modifiers: unknown[]; extraIngredients: unknown[]; notes: string }) =>
      l.productVariantId === variant.id && l.modifiers.length === 0 && l.extraIngredients.length === 0 && l.notes === "";
    // Piezas de Pet Shop: no se agrega más de lo que hay.
    if (variant.stock !== null) {
      const inCart = useCartStore
        .getState()
        .lines.filter((l) => l.productVariantId === variant.id)
        .reduce((n, l) => n + l.quantity, 0);
      if (inCart >= variant.stock) {
        notify(
          variant.stock === 0
            ? `${product.name}: ya no hay piezas.`
            : variant.stock === 1
              ? `${product.name} es pieza única y ya está en la cuenta.`
              : `${product.name}: solo quedan ${variant.stock} y ya están en la cuenta.`,
          "error",
          undefined,
          { placement: "catalogo" }
        );
        return;
      }
    }
    addLine(input);
    // "Pelota agregado." en vez de "Pelota · Única agregado.".
    const genericVariant = /^[uú]nica$/i.test(variant.name.trim());
    const label = genericVariant ? product.name : `${product.name} · ${variant.name}`;
    notify(
      `${label} agregado.`,
      "success",
      {
        label: "Deshacer",
        onClick: () => {
          const line = useCartStore.getState().lines.find(isSame);
          if (line) useCartStore.getState().decrementLine(line.lineId);
        },
      },
      { placement: "catalogo" }
    );
  }

  // Desde el diálogo (bebidas con tamaño, extras…): mismo aviso con
  // "Deshacer" que el agregado directo; en el celular la cuenta está oculta
  // y sin aviso no se sabía si entró (auditoría 15/12/2026, A5).
  function addFromDialog(input: Parameters<typeof addLine>[0]) {
    const before = useCartStore.getState().lines.reduce((n, l) => n + l.quantity, 0);
    addLine(input);
    if (useCartStore.getState().lines.reduce((n, l) => n + l.quantity, 0) === before) return;
    const signature = lineSignature(input);
    const genericVariant = /^[uú]nica$/i.test(input.variantName.trim());
    const label = genericVariant || !input.variantName ? input.productName : `${input.productName} · ${input.variantName}`;
    notify(
      `${label} agregado.`,
      "success",
      {
        label: "Deshacer",
        onClick: () => {
          const line = useCartStore.getState().lines.find((l) => lineSignature(l) === signature);
          if (line) useCartStore.getState().decrementLine(line.lineId);
        },
      },
      { placement: "catalogo" }
    );
  }

  // Tocar un producto (o Enter con un solo resultado): los de tienda con una
  // sola presentación se agregan directo; los demás abren el diálogo.
  function selectProduct(product: CatalogProduct) {
    // Con el resultado de la venta anterior a la vista se empieza la
    // siguiente: se cierra el resultado (como "Nueva venta"). Con PIN por
    // venta pendiente, primero se pregunta quién atiende.
    if (confirmationOpen) {
      setCloseConfirmationSignal((n) => n + 1);
      if (needsIdentification) return;
    }
    if (isQuickAddProduct(product)) {
      addDirect(product, product.variants[0]);
      return;
    }
    setSelectedProduct(product);
    setProductDialogOpen(true);
  }

  // Atajos de teclado (leyenda en la barra de sesión): "/" busca, F2 cobra,
  // Esc sale del cobro. Enter en el buscador lo maneja el catálogo. Con un
  // diálogo abierto, el diálogo manda.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const dialogOpen = document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
      if (e.key === "F2") {
        e.preventDefault();
        if (!dialogOpen) shortcutButton("cobrar")?.click();
        return;
      }
      if (dialogOpen) return;
      if (e.key === "/" && !isTypingTarget(e.target)) {
        const search = document.querySelector<HTMLInputElement>('[data-scan-target="catalog"]');
        if (search && search.getClientRects().length > 0) {
          e.preventDefault();
          search.focus();
          search.select();
        }
        return;
      }
      if (e.key === "Escape" && !isTypingTarget(e.target)) {
        shortcutButton("cerrar")?.click();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Aviso de turno largo: delgado y ocultable mientras dure la sesión del
  // navegador (vuelve con un turno distinto).
  const noticeKey = `aviso-turno-oculto:${shiftId}`;
  const [shiftNoticeHidden, setShiftNoticeHidden] = useState(true);
  useEffect(() => {
    try {
      setShiftNoticeHidden(sessionStorage.getItem(noticeKey) === "1");
    } catch {
      setShiftNoticeHidden(false);
    }
  }, [noticeKey]);
  function hideShiftNotice() {
    setShiftNoticeHidden(true);
    try {
      sessionStorage.setItem(noticeKey, "1");
    } catch {
      // Sin sessionStorage: se oculta solo en esta vista.
    }
  }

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

  // Pedidos en línea (lib/online-store.ts): el contador vive en el shell
  // (OnlineOrdersProvider, en toda la app); aquí, el botón abre el panel
  // rápido con "Listo" y "Cobrar". "Cobrar en caja" desde /pedidos o desde
  // el panel abre /pos?pedido=<id>, que carga el pedido en la comanda con
  // su cliente.
  const router = useRouter();
  const searchParams = useSearchParams();
  const onlineOrder = useCartStore((s) => s.onlineOrder);
  const { counts: onlineCounts } = useOnlineOrders();
  const [ordersPanelOpen, setOrdersPanelOpen] = useState(false);

  const orderToLoad = searchParams.get("pedido");
  useEffect(() => {
    if (!cartReady || !orderToLoad || locked) return;
    router.replace("/pos");
    const cart = useCartStore.getState();
    if (cart.onlineOrder?.id === orderToLoad) return;
    if (cart.lines.length > 0 || cart.activeTabId) {
      notify("Termina o deja en espera la cuenta actual antes de cobrar el pedido en línea.", "error");
      return;
    }
    loadOnlineOrderForPos({ employeeId: employee.id, orderId: orderToLoad })
      .then(({ order, lines, customer, prepaid }) => {
        const store = useCartStore.getState();
        store.clear();
        store.setActiveTabId(null);
        store.setOrderType(order.fulfillment === "ENVIO" ? "DOMICILIO" : "PARA_LLEVAR");
        for (const line of lines) {
          store.addLine({ ...line, modifiers: [], extraIngredients: [], notes: "" });
        }
        store.setOnlineOrder({ id: order.id, folio: order.folio, prepaid });
        const orderCustomer = useOrderCustomerStore.getState();
        orderCustomer.setSelectedCustomer(customer);
        orderCustomer.setDomicilioAddress(order.address ?? customer?.address ?? "");
        orderCustomer.setDomicilioOrigen("WEB");
        notify(
          !prepaid
            ? `Pedido ${order.folio} cargado en la cuenta.`
            : prepaid.online
              ? `Pedido ${order.folio} cargado: ya está pagado en línea.`
              : `Apartado ${order.folio} cargado: lo abonado se aplica al cobrar.`
        );
      })
      .catch((err) => notify(err instanceof Error ? err.message : "No se pudo cargar el pedido.", "error"));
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
          {/* Con pedidos nuevos lleva texto a cualquier ancho ("2 nuevos");
              sin ellos, solo ícono hasta 2xl. */}
          <Button
            type="button"
            variant="outline"
            onClick={() => setOrdersPanelOpen(true)}
            aria-label={`Pedidos en línea${onlineCounts?.nuevos ? ` (${newOrdersLabel(onlineCounts.nuevos)})` : ""}`}
            title="Pedidos en línea"
            data-testid="boton-pedidos"
            className={cn(
              "relative h-11",
              onlineCounts?.nuevos
                ? "gap-1 border-destructive px-2.5 text-destructive"
                : "w-11 px-0 2xl:w-auto 2xl:px-3"
            )}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {onlineCounts?.nuevos ? (
              <span className="whitespace-nowrap font-semibold">{newOrdersLabel(onlineCounts.nuevos)}</span>
            ) : (
              <span className="hidden 2xl:inline">Pedidos</span>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="relative h-11 w-11 px-0 2xl:w-auto 2xl:px-3"
            title="Cuentas en espera"
            onClick={() => setOpenTabsDialogOpen(true)}
            aria-label={`Cuentas en espera${openTabsCount > 0 ? ` (${openTabsCount})` : ""}`}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span className="hidden 2xl:inline">En espera</span>
            {openTabsCount > 0 && (
              <span className={COUNT_BADGE}>
                {openTabsCount}
              </span>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-11 px-0 2xl:w-auto 2xl:px-3"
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
            className={buttonVariants({ variant: "outline", className: "h-11 w-11 px-0 2xl:w-auto 2xl:px-3" })}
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
      <div className="flex h-full min-w-0 flex-col overflow-y-auto">
        {/* Barra de la orden: en tablet/escritorio, tipo de orden, mesa y
            cliente viven aquí (antes llenaban la cabecera de la cuenta y
            dejaban poco espacio a los productos); en celular siguen en la
            hoja de la cuenta. Retiro/ingreso y Apertura, poco frecuentes,
            quedan solo con ícono hasta xl. */}
        <div className="flex-shrink-0 border-b border-border px-3 py-2 sm:px-5">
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
        {shiftInfo.overdue && !shiftNoticeHidden && (
          <div
            role="status"
            data-testid="aviso-turno-abierto"
            className="flex min-h-9 flex-shrink-0 items-center gap-2 border-b border-amber-300 bg-amber-50 py-0.5 pl-3 pr-1 text-sm text-amber-950 sm:pl-5 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <TriangleAlert className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span
              className="min-w-0 flex-1 truncate"
              title={`La caja está abierta desde el ${shiftInfo.openedAtLabel}; la abrió ${shiftInfo.cashierName}. Haz el corte y abre un turno nuevo.`}
            >
              Caja abierta desde el {shiftInfo.openedAtLabel} (
              {shiftInfo.hoursOpen >= 48
                ? `${Math.floor(shiftInfo.hoursOpen / 24)} días`
                : `${shiftInfo.hoursOpen} horas`}
              ) por <strong>{shiftInfo.cashierName}</strong>. Haz el corte.
            </span>
            <Link href="/caja" className="inline-flex min-h-9 flex-shrink-0 items-center px-1 font-medium underline">
              Ir a Caja
            </Link>
            <button
              type="button"
              onClick={hideShiftNotice}
              aria-label="Ocultar aviso"
              title="Ocultar por esta sesión"
              className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md hover:bg-amber-100 dark:hover:bg-amber-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {/* Mínimo para 2 filas de tarjetas (buscador + más vendidos + 2
            filas de ~10 rem): si la barra de arriba crece, se recorre toda
            la columna en vez de dejar la rejilla en 0 px. */}
        <div className="min-h-[34rem] flex-1 md:overflow-hidden" data-testid="catalogo-pos">
          <CatalogBrowser
            catalog={catalog}
            topSellerIds={topSellerIds}
            query={catalogQuery}
            onQueryChange={setCatalogQuery}
            onSelectProduct={selectProduct}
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
        onAdd={addFromDialog}
      />

      <OnlineOrdersPanel
        open={ordersPanelOpen}
        onOpenChange={setOrdersPanelOpen}
        employeeId={employee.id}
        onCharge={(orderId) => router.push(`/pos?pedido=${orderId}`)}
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
