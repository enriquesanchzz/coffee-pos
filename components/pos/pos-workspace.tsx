"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CatalogCategory, CatalogProduct, ExtraIngredientOption } from "@/lib/catalog";
import { useBarcodeScanner } from "./use-barcode-scanner";
import { useToast } from "@/components/ui/toast";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList, FileText, ShoppingBag, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CatalogBrowser } from "./catalog-browser";
import { CartPanel } from "./cart-panel";
import { ProductOptions } from "./product-options";
import { OpenTabsDialog } from "./open-tabs-dialog";
import { SaleIdentifyDialog } from "./sale-identify-dialog";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { lineSignature, useCartStore, type AddLineInput, type CartLine } from "./cart-store";
import { variantLabel } from "@/lib/variant-label";
import { isQuickAddProduct, isTypingTarget } from "@/lib/pos-quick";
import { getTabDetail as getTabDetailAction, listOpenTabs as listOpenTabsAction, type OpenTabDetail, type OpenTabSummary } from "@/actions/pos";
import { CashMovementDialog } from "@/components/caja/cash-movement-dialog";
import { withActionErrors } from "@/lib/action-result";
import { useOrderCustomerStore } from "./order-customer-store";
import { loadOnlineOrderForPos as loadOnlineOrderForPosAction } from "@/actions/online-orders";
import { useOnlineOrders } from "@/components/layout/online-orders-context";
import { newOrdersLabel } from "@/lib/online-orders-alert";
import { OnlineOrdersPanel } from "./online-orders-panel";
import { cn, formatCurrency, pluralize, posAccentClass } from "@/lib/utils";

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
  promotionsActive,
  branchId,
  shiftId,
  shiftInfo,
  employee,
  extraIngredientOptions,
  allergenSuggestions,
  locked = false,
}: {
  catalog: CatalogCategory[];
  // De más a menos vendido: ordenan "Todo" (lib/catalog.ts getTopSellerProductIds).
  topSellerIds?: string[];
  // Promociones automáticas encendidas (lib/promotions.ts hasActivePromotions).
  promotionsActive: boolean;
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
  // Opciones abiertas en el lugar del catálogo: un producto por agregar o,
  // con lineId, una línea de la cuenta que se está cambiando.
  const [options, setOptions] = useState<{ product: CatalogProduct; lineId: string | null; key: number } | null>(null);
  function openOptions(product: CatalogProduct, lineId: string | null = null) {
    // Van en el mismo lugar que el cobro (escanear o "Cambiar" al cobrar).
    setCheckoutOpen(false);
    setOptions((prev) => ({ product, lineId, key: (prev?.key ?? 0) + 1 }));
  }
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const handleCheckoutOpenChange = useCallback((open: boolean) => {
    setCheckoutOpen(open);
    if (open) setOptions(null);
  }, []);
  const productByVariant = useMemo(() => {
    const map = new Map<string, CatalogProduct>();
    for (const category of catalog) {
      for (const product of category.products) for (const variant of product.variants) map.set(variant.id, product);
    }
    return map;
  }, [catalog]);
  const [movementOpen, setMovementOpen] = useState(false);
  const [openTabsDialogOpen, setOpenTabsDialogOpen] = useState(false);
  const [activeTabSummary, setActiveTabSummary] = useState<OpenTabDetail | null>(null);
  // Cuentas en espera ahora mismo — para que no se le olvide al cajero que
  // hay cuentas sin cobrar (QA de octubre 2026): su número va en el botón y,
  // con la cuenta vacía, la lista en la columna. Se refresca al montar, al
  // vaciarse la cuenta, al dejar/agregar a una y al cerrar el diálogo.
  const [openTabs, setOpenTabs] = useState<OpenTabSummary[]>([]);
  const openTabsCount = openTabs.length;

  function refreshOpenTabs() {
    listOpenTabs(branchId)
      .then(setOpenTabs)
      .catch(() => {});
  }

  const addLine = useCartStore((s) => s.addLine);
  const activeTabId = useCartStore((s) => s.activeTabId);
  const hasLines = useCartStore((s) => s.lines.length > 0);
  useEffect(() => {
    if (!hasLines) refreshOpenTabs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, hasLines]);
  const editingLine = useCartStore((s) =>
    options?.lineId ? (s.lines.find((l) => l.lineId === options.lineId) ?? null) : null
  );
  // La línea que se cambiaba ya no está (quitada, vaciada, cobrada).
  const editingGone = Boolean(options?.lineId) && !editingLine;
  useEffect(() => {
    if (editingGone) setOptions(null);
  }, [editingGone]);
  const itemCount = useCartStore((s) => s.lines.reduce((sum, l) => sum + l.quantity, 0));
  const cartSubtotal = useCartStore((s) => s.subtotal());
  // Celular (< md): la cuenta ocupa la pantalla y se abre desde la barra fija
  // "Ver cuenta" (QA-005); en tablet/escritorio es columna.
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const { pinLockMinutes, requirePinPerSale } = useBusinessSettings();
  // Con PIN por venta, cerrar el resultado de una venta deja el POS por
  // identificar. `locked` llega del servidor un momento después de cobrar;
  // no se espera a él para no abrir un producto en ese intervalo.
  const needsIdentification = locked || requirePinPerSale;
  // El aviso de la venta recién cobrada (cambio a entregar, ticket) se ve
  // primero; al cerrarlo aparece "¿Quién atiende?".
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  // Estable: CartPanel lo llama en un efecto.
  const handleConfirmationOpenChange = useCallback((open: boolean) => {
    setConfirmationOpen(open);
    // Venta terminada: lo que quedó a medio elegir era de esa cuenta.
    if (open) setOptions(null);
  }, []);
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
      openOptions(product);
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
  function addFromDialog(input: AddLineInput) {
    const count = () => useCartStore.getState().lines.reduce((n, l) => n + l.quantity, 0);
    const before = count();
    addLine(input);
    const added = count() - before;
    if (added <= 0) return;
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
          if (line) for (let i = 0; i < added; i++) useCartStore.getState().decrementLine(line.lineId);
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
    openOptions(product);
  }

  // "Cambiar" en la cuenta. Sin él: productos de un toque (no hay nada que
  // elegir) y lo que trae un pedido en línea (es lo que pidió el cliente).
  function canEditLine(line: CartLine) {
    const product = productByVariant.get(line.productVariantId);
    return !onlineOrder && product !== undefined && !isQuickAddProduct(product);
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
        refreshOpenTabs();
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const shiftNotice = shiftInfo.overdue && !shiftNoticeHidden && (
    <div
      role="status"
      data-testid="aviso-turno-abierto"
      title={`La caja está abierta desde el ${shiftInfo.openedAtLabel}; la abrió ${shiftInfo.cashierName}. Haz el corte y abre un turno nuevo.`}
      className="flex h-12 flex-shrink-0 items-center rounded-2xl border border-warning/40 bg-warning-muted pl-4 text-sm text-foreground"
    >
      <span className="whitespace-nowrap">
        Caja abierta hace{" "}
        {shiftInfo.hoursOpen >= 48 ? `${Math.floor(shiftInfo.hoursOpen / 24)} días` : `${shiftInfo.hoursOpen} horas`}
        <span className="sr-only">, la abrió {shiftInfo.cashierName}</span>
      </span>
      <Link
        href="/caja"
        className="inline-flex h-11 items-center whitespace-nowrap px-2.5 font-semibold underline underline-offset-4"
      >
        Hacer corte
      </Link>
      <button
        type="button"
        onClick={hideShiftNotice}
        aria-label="Ocultar aviso"
        title="Ocultar por esta sesión"
        className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl hover:bg-warning/10"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    // Celular: catálogo a pantalla completa + barra "Ver cuenta" que abre la
    // cuenta. Tablet: cuenta a 360px; pantallas más anchas 400/440px. El
    // cobro (checkout-form.tsx) se coloca encima del catálogo y el resultado
    // (receipt-panel.tsx) encima de todo: por eso es `relative`. El panel de
    // pedidos
    // en línea y los avisos del catálogo se alinean a ese ancho
    // (components/ui/dialog.tsx y toast.tsx).
    <div className="relative grid h-full grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_360px] md:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]">
      <div className="relative h-full min-w-0">
        {/* Con las opciones abiertas el catálogo solo se oculta: al volver
            sigue en la misma categoría y altura. */}
        <div className={cn("h-full overflow-y-auto", (options || checkoutOpen || confirmationOpen) && "invisible")}>
          {/* Alto mínimo: en una pantalla muy baja (celular acostado) se recorre
              la columna en vez de dejar la rejilla en 0 px. */}
          <div className="h-full min-h-[26rem]" data-testid="catalogo-pos">
            <CatalogBrowser
              catalog={catalog}
              topSellerIds={topSellerIds}
              query={catalogQuery}
              onQueryChange={setCatalogQuery}
              onSelectProduct={selectProduct}
              notice={shiftNotice}
              actions={posActions}
            />
          </div>
        </div>
        {options && !editingGone && (
          <ProductOptions
            key={options.key}
            product={options.product}
            line={editingLine}
            extraIngredientOptions={extraIngredientOptions}
            onClose={() => setOptions(null)}
            onSubmit={(input) => {
              if (options.lineId) useCartStore.getState().updateLine(options.lineId, input);
              else addFromDialog(input);
              setOptions(null);
            }}
          />
        )}
      </div>

      <div className="border-t border-border bg-background p-2 md:hidden">
        <button
          type="button"
          aria-expanded={mobileCartOpen}
          aria-controls="cuenta"
          onClick={() => setMobileCartOpen(true)}
          className={cn(
            "flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-5 text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
            posAccentClass
          )}
        >
          <span>
            Ver cuenta
            <span className="font-normal">
              {itemCount > 0 && ` · ${pluralize(itemCount, "pieza")}`}
              {activeTabId && " · en espera"}
            </span>
          </span>
          <span className="tabular-nums">{formatCurrency(cartSubtotal)}</span>
        </button>
      </div>

      <section
        id="cuenta"
        aria-label="Cuenta"
        className={cn(
          "min-h-0 md:static md:z-auto md:block md:h-full",
          mobileCartOpen ? "fixed inset-0 z-40 h-dvh overflow-hidden bg-background" : "hidden"
        )}
      >
        <CartPanel
            branchId={branchId}
            shiftId={shiftId}
            employeeId={employee.id}
            employeeName={employee.name}
            cashierName={shiftInfo.cashierName}
            allergensByVariant={allergensByVariant}
            allergenSuggestions={allergenSuggestions}
            activeTabSummary={activeTabSummary}
            openTabs={openTabs}
            promotionsActive={promotionsActive}
            onShowOpenTabs={() => setOpenTabsDialogOpen(true)}
            onBack={() => setMobileCartOpen(false)}
            onConfirmationOpenChange={handleConfirmationOpenChange}
            canEditLine={canEditLine}
            onEditLine={(line) => {
              const product = productByVariant.get(line.productVariantId);
              if (product) openOptions(product, line.lineId);
            }}
            closeConfirmationSignal={closeConfirmationSignal}
            checkoutOpen={checkoutOpen}
            onCheckoutOpenChange={handleCheckoutOpenChange}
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
              refreshOpenTabs();
            }}
          />
      </section>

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
          if (!next) refreshOpenTabs();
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
