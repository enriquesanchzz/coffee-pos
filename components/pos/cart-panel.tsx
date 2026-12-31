"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ChevronLeft, ClipboardList, Coffee, LogOut, PawPrint, TriangleAlert, XCircle } from "lucide-react";
import { useCartStore, lineUnitPrice, lineCap, cartLineToSaleItemInput, type CartLine } from "./cart-store";
import { piecesLabel } from "@/lib/pos-quick";
import { groupLinesByUnit } from "@/lib/pos-catalog";
import { includedTax } from "@/lib/settings-shared";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { openTab as openTabAction, addItemsToTab as addItemsToTabAction, removeTabItem as removeTabItemAction, updateTabItemQuantity as updateTabItemQuantityAction, type OpenTabDetail, type OpenTabItem, type OpenTabSummary } from "@/actions/pos";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency, pluralize, posAccentClass, unitLabel } from "@/lib/utils";
import { OrderBar } from "./order-bar";
import { useOrderCustomerStore } from "./order-customer-store";
import { HeldTabsList } from "./open-tabs-dialog";
import { CheckoutForm, type SaleReceipt } from "./checkout-form";
import { LayawayPanel } from "./layaway-panel";
import { ReceiptPanel, type LayawayReceipt, type TabConfirmation } from "./receipt-panel";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CancelSaleDialog } from "@/components/caja/cancel-sale-dialog";
import type { ShiftSaleRow } from "@/lib/shift";
import { isShortageError } from "@/lib/stock";
import { isAuthorizationRequiredError } from "@/lib/tab-corrections";
import { Dialog } from "@/components/ui/dialog";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { MAX_LINE_QUANTITY } from "@/lib/constants";
import { findAllergyConflicts } from "@/lib/allergens";
import { isLayawayLine } from "@/lib/layaways-shared";
import { Alert } from "@/components/ui/alert";
import { withActionErrors, NetworkError } from "@/lib/action-result";
import { randomId } from "@/lib/id";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const openTab = withActionErrors(openTabAction);
const addItemsToTab = withActionErrors(addItemsToTabAction);
const removeTabItem = withActionErrors(removeTabItemAction);
const updateTabItemQuantity = withActionErrors(updateTabItemQuantityAction);

const temperatureLabels: Record<string, string> = {
  CALIENTE: "Caliente",
  FRIO: "Frío",
  FRAPPE: "Frappé",
};

export function CartPanel({
  branchId,
  shiftId,
  employeeId,
  employeeName,
  cashierName,
  allergensByVariant,
  allergenSuggestions,
  activeTabSummary,
  openTabs,
  promotionsActive,
  onShowOpenTabs,
  onBack,
  onTabChanged,
  onConfirmationOpenChange,
  closeConfirmationSignal = 0,
  checkoutOpen,
  onCheckoutOpenChange,
  canEditLine,
  onEditLine,
}: {
  branchId: string;
  shiftId: string;
  employeeId: string;
  // Quién atiende (la venta queda a su nombre); con PIN por venta cambia al
  // identificarse en el popup.
  employeeName: string;
  // Quien abrió la caja (puede no ser quien atiende).
  cashierName: string;
  allergensByVariant: Record<string, string[]>;
  allergenSuggestions: string[];
  // Resumen de la cuenta que se está retomando (null = carrito normal).
  activeTabSummary: OpenTabDetail | null;
  // Cuentas en espera: con la cuenta vacía se listan aquí con "Retomar".
  openTabs: OpenTabSummary[];
  // Hay promociones automáticas encendidas (se calculan al cobrar).
  promotionsActive: boolean;
  onShowOpenTabs: () => void;
  // Celular: la cuenta ocupa la pantalla y ‹ regresa al catálogo.
  onBack: () => void;
  onTabChanged: () => void;
  // Si el aviso de "Venta registrada"/"Pedido en espera" está abierto (el
  // PIN por venta espera a que se cierre, ver PosWorkspace).
  onConfirmationOpenChange?: (open: boolean) => void;
  // Lo incrementa el POS al tocar un producto con el resultado a la vista:
  // se cierra como si se presionara "Nueva venta".
  closeConfirmationSignal?: number;
  // El cobro ocupa el lugar del catálogo: el POS también debe saberlo.
  checkoutOpen: boolean;
  onCheckoutOpenChange: (open: boolean) => void;
  // "Cambiar" abre la línea con sus opciones (solo si hay algo que elegir).
  canEditLine: (line: CartLine) => boolean;
  onEditLine: (line: CartLine) => void;
}) {
  const {
    lines,
    incrementLine,
    decrementLine,
    removeLine,
    restoreLine,
    subtotal,
    orderType,
    setOrderType,
    tableNumber,
    setTableNumber,
    activeTabId,
    setActiveTabId,
    onlineOrder,
    clear,
  } = useCartStore();
  const notify = useToast();
  // "Apartar" (lib/layaways.ts): ocupa el lugar del cobro y toma solo las
  // piezas de Pet Shop; la cafetería se queda en la cuenta. No en cuentas
  // retomadas ni en pedidos en línea.
  const [layawayMode, setLayawayMode] = useState(false);
  const layawayLines = activeTabId || onlineOrder ? [] : lines.filter(isLayawayLine);
  const canLayaway = layawayLines.length > 0;
  useEffect(() => {
    if (!checkoutOpen) setLayawayMode(false);
  }, [checkoutOpen]);
  const [tabError, setTabError] = useState<string | null>(null);
  const [isSavingTab, startSavingTab] = useTransition();
  // Id de este intento de "dejar cuenta abierta"/"agregar ronda" (ver
  // clientRequestId en checkout-form.tsx): se reutiliza en reintentos para
  // que el servidor nunca lo aplique dos veces. Se reinicia si cambia el
  // carrito o la mesa/cuenta activa.
  const tabRequestIdRef = useRef<string | null>(null);
  // Conserva el allowShortage del intento que falló por red, para que el
  // reintento automático mande exactamente lo mismo (no vuelva a mostrar
  // la advertencia de faltantes si el cajero ya la había confirmado).
  const tabRetryAllowShortageRef = useRef(false);
  const [tabOfflineRetry, setTabOfflineRetry] = useState(false);
  useEffect(() => {
    tabRequestIdRef.current = null;
    setTabOfflineRetry(false);
  }, [lines, activeTabId]);
  // Item de la cuenta ya registrada que se está quitando/ajustando ahora
  // mismo — deshabilita sus botones para no disparar dos correcciones a
  // la vez sobre la misma línea.
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);
  const [registeredError, setRegisteredError] = useState<string | null>(null);
  // Corrección de un producto con más de unos minutos en la cuenta: el
  // servidor pide el PIN de un gerente (ver authorizeTabCorrection en
  // actions/pos.ts) y aquí se captura para reintentarla.
  const [authRequest, setAuthRequest] = useState<{
    item: OpenTabItem;
    newQuantity: number | null; // null = quitar
    message: string;
  } | null>(null);
  const [authPin, setAuthPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthorizing, startAuthorizing] = useTransition();

  // Se está registrando la venta: la cuenta no se toca hasta que responda.
  const accountRef = useRef<HTMLDivElement>(null);
  const handleChargingChange = useCallback((charging: boolean) => {
    if (accountRef.current) accountRef.current.inert = charging;
  }, []);
  // Sin nada que cobrar (Vaciar, quitar lo último, salir de la cuenta) se
  // regresa a armar la venta.
  const nothingToCharge = lines.length === 0 && !activeTabId;
  useEffect(() => {
    if (checkoutOpen && (nothingToCharge || (layawayMode && !canLayaway))) onCheckoutOpenChange(false);
  }, [checkoutOpen, nothingToCharge, layawayMode, canLayaway, onCheckoutOpenChange]);

  // Cliente/domicilio: los captura la barra de la orden (OrderBar) y los lee
  // el cobro — ver order-customer-store.ts.
  const {
    selectedCustomer,
    setSelectedCustomer,
    domicilioAddress,
    setDomicilioAddress,
    domicilioOrigen,
    resetOrderCustomer,
    setDomicilioError,
  } = useOrderCustomerStore();

  // Al retomar una cuenta, el cliente (y su domicilio) pasan a ser los de
  // ESA cuenta — o ninguno. Sin esto, pasar de la cuenta de Ana a otra sin
  // cliente le abonaba a Ana los puntos de la segunda. Solo al cambiar de
  // cuenta: un cliente elegido a mano se respeta mientras se siga en ella.
  const shownTabId = useRef<string | null>(null);
  useEffect(() => {
    if (!activeTabSummary || activeTabSummary.id !== activeTabId) return;
    if (shownTabId.current === activeTabSummary.id) return;
    shownTabId.current = activeTabSummary.id;
    setSelectedCustomer(activeTabSummary.customer);
    setDomicilioAddress(activeTabSummary.customer?.address ?? "");
  }, [activeTabSummary, activeTabId, setSelectedCustomer, setDomicilioAddress]);
  // Al cambiar de cuenta (o salir de una, p. ej. si no se pudo cargar), el
  // cliente anterior se quita de inmediato: mientras llega el detalle de la
  // nueva no debe poder cobrarse a nombre de quien estaba antes.
  useEffect(() => {
    if (activeTabId === shownTabId.current) return;
    setSelectedCustomer(null);
    setDomicilioAddress("");
    if (!activeTabId) shownTabId.current = null;
  }, [activeTabId, setSelectedCustomer, setDomicilioAddress]);

  // Productos de la cuenta que contienen algo a lo que es alérgica una
  // mascota del cliente (CRM-02). Solo avisa: puede ser para otra mascota.
  const allergyConflicts = selectedCustomer
    ? findAllergyConflicts(selectedCustomer.pets, [
        ...(activeTabSummary?.items ?? []).map((item) => ({
          key: item.id,
          productName: item.productName,
          allergenTags: item.allergenTags,
        })),
        ...lines.map((line) => ({
          key: line.lineId,
          productName: line.productName,
          allergenTags: allergensByVariant[line.productVariantId] ?? [],
        })),
      ])
    : [];
  const conflictsByKey = new Map<string, string[]>();
  for (const c of allergyConflicts) {
    conflictsByKey.set(c.key, [...(conflictsByKey.get(c.key) ?? []), `${c.petName}: ${c.allergens.join(", ")}`]);
  }

  // Confirmación de la última acción — venta cobrada o cuenta dejada
  // abierta — como popup modal (antes la venta se quedaba como un aviso
  // fijo en la lista que había que cerrar a mano, y dejar una cuenta
  // abierta no avisaba nada, QA de octubre 2026).
  const [lastReceipt, setLastReceipt] = useState<SaleReceipt | null>(null);
  const [tabConfirmation, setTabConfirmation] = useState<TabConfirmation | null>(null);
  const [layawayReceipt, setLayawayReceipt] = useState<LayawayReceipt | null>(null);
  const confirmationOpen = lastReceipt !== null || tabConfirmation !== null || layawayReceipt !== null;
  const closeConfirmation = useCallback(() => {
    setLastReceipt(null);
    setTabConfirmation(null);
    setLayawayReceipt(null);
  }, []);
  useEffect(() => {
    onConfirmationOpenChange?.(confirmationOpen);
  }, [confirmationOpen, onConfirmationOpenChange]);
  useEffect(() => {
    if (closeConfirmationSignal !== 0) closeConfirmation();
  }, [closeConfirmationSignal, closeConfirmation]);

  function resetOrderState() {
    resetOrderCustomer();
    setOrderType("PARA_LLEVAR");
    setTableNumber("");
    setActiveTabId(null);
  }

  // Soltar la cuenta retomada (sigue en espera, sin cambios) y volver a
  // una venta nueva. La ronda sin agregar se descarta (se confirma antes).
  const [confirmExitTab, setConfirmExitTab] = useState(false);
  const [tabToCancel, setTabToCancel] = useState<ShiftSaleRow | null>(null);
  function exitTab(message = "Saliste de la cuenta — sigue en espera.") {
    useCartStore.getState().clear();
    setTabError(null);
    setRegisteredError(null);
    resetOrderState();
    onTabChanged();
    if (message) notify(message);
  }

  // "Vaciar": quita todos los productos de la cuenta, con Deshacer. En un
  // pedido en línea también suelta el pedido y su cliente (sigue pendiente
  // en Pedidos). En una cuenta retomada solo quita la ronda actual.
  function emptyCart() {
    const before = useCartStore.getState();
    const { selectedCustomer: customer, domicilioAddress: address, domicilioOrigen: origin } = useOrderCustomerStore.getState();
    setTabError(null);
    clear();
    if (before.onlineOrder) resetOrderState();
    notify(
      before.onlineOrder ? `Pedido ${before.onlineOrder.folio} quitado de la cuenta.` : "Cuenta vacía.",
      "info",
      {
        label: "Deshacer",
        onClick: () => {
          const now = useCartStore.getState();
          // Ya se empezó otra cuenta: no se le mezclan estos productos.
          if (now.activeTabId !== before.activeTabId || now.onlineOrder || (before.onlineOrder && now.lines.length > 0)) {
            notify("No se pudo deshacer: ya hay otra cuenta en curso.", "error");
            return;
          }
          for (const line of before.lines) now.restoreLine(line);
          if (before.onlineOrder) {
            now.setOnlineOrder(before.onlineOrder);
            now.setOrderType(before.orderType);
            now.setTableNumber(before.tableNumber);
            const orderCustomer = useOrderCustomerStore.getState();
            orderCustomer.setSelectedCustomer(customer);
            orderCustomer.setDomicilioAddress(address);
            orderCustomer.setDomicilioOrigen(origin);
          }
        },
      },
      { placement: "catalogo" }
    );
  }

  // Se quita solo lo apartado: la cafetería sigue en la cuenta, con su cliente.
  function handleLayawayCreated(receipt: LayawayReceipt, lineIds: string[]) {
    for (const id of lineIds) removeLine(id);
    setTabError(null);
    setLayawayReceipt(receipt);
    onCheckoutOpenChange(false);
    if (useCartStore.getState().lines.length === 0) resetOrderState();
  }

  function handleConfirmed(receipt: SaleReceipt) {
    setTabConfirmation(null);
    setLastReceipt(receipt);
    onCheckoutOpenChange(false);
    resetOrderState();
    // Si se cobró una cuenta de Mesa, ya no está abierta — refresca el
    // contador de "Cuentas en espera".
    onTabChanged();
  }

  // Advertencia de insumos insuficientes al dejar/agregar a una cuenta
  // abierta: el servidor la rechaza con un mensaje que empieza con
  // SHORTAGE_ERROR_PREFIX y aquí se ofrece reintentar confirmando.
  const [shortageMessage, setShortageMessage] = useState<string | null>(null);

  // "Imprimir cuenta" con una ronda sin agregar: se agrega la ronda y luego
  // se abre la pre-cuenta (UX-06). La pestaña se abre en el clic (si se
  // abre después de esperar al servidor, el navegador la bloquea) y se
  // dirige a la cuenta cuando la ronda ya quedó guardada.
  const [confirmPrint, setConfirmPrint] = useState(false);
  const printWindowRef = useRef<{ win: Window; url: string } | null>(null);
  function closePendingPrint() {
    printWindowRef.current?.win.close();
    printWindowRef.current = null;
  }
  function addRoundAndPrint() {
    setConfirmPrint(false);
    if (!activeTabId) return;
    const win = window.open("about:blank", "_blank");
    if (win) printWindowRef.current = { win, url: `/pos/cuenta/${activeTabId}` };
    handleLeaveOpen();
  }

  function handleLeaveOpen(allowShortage = false) {
    setTabError(null);
    setShortageMessage(null);
    if (lines.length === 0) return;
    // Referencia del pedido en espera: el número de mesa; fuera de Mesa, el
    // nombre del cliente si hay uno elegido (el campo "¿A nombre de
    // quién?" ni se muestra) o lo que se escribió. Si ya hay otro pedido
    // con ese nombre, el servidor le agrega " (2)" (ver openTab).
    const reference =
      orderType === "CONSUMO_LOCAL" ? tableNumber.trim() : (selectedCustomer?.name ?? tableNumber).trim();
    if (!activeTabId && !reference) {
      setTabError(
        orderType === "CONSUMO_LOCAL"
          ? "Escribe el número de mesa para dejarla en espera."
          : orderType === "DOMICILIO"
            ? "Elige al cliente para dejar el pedido en espera."
            : "Escribe a nombre de quién va el pedido (o elige al cliente) para dejarlo en espera."
      );
      return;
    }

    if (!tabRequestIdRef.current) tabRequestIdRef.current = randomId();
    const clientRequestId = tabRequestIdRef.current;
    tabRetryAllowShortageRef.current = allowShortage;

    startSavingTab(async () => {
      try {
        const items = lines.map(cartLineToSaleItemInput);
        const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
        const isNewTab = !activeTabId;
        const total = (activeTabSummary?.total ?? 0) + subtotal();
        let resolvedTableNumber = reference;
        if (activeTabId) {
          await addItemsToTab({ saleId: activeTabId, branchId, shiftId, employeeId, items, allowShortage, clientRequestId });
        } else {
          const opened = await openTab({
            branchId,
            shiftId,
            employeeId,
            tableNumber: reference,
            orderType,
            domicilioOrigen: orderType === "DOMICILIO" ? domicilioOrigen : undefined,
            customerId: selectedCustomer?.id,
            items,
            allowShortage,
            clientRequestId,
          });
          resolvedTableNumber = opened.tableNumber ?? reference;
        }
        tabRequestIdRef.current = null;
        setTabOfflineRetry(false);
        if (printWindowRef.current) {
          printWindowRef.current.win.location.href = printWindowRef.current.url;
          printWindowRef.current = null;
        }
        useCartStore.getState().clear();
        setLastReceipt(null);
        setTabConfirmation({ tableNumber: resolvedTableNumber, orderType, itemCount, total, isNewTab });
        resetOrderState();
        onTabChanged();
      } catch (err) {
        const message = err instanceof Error ? err.message : "No se pudo dejar la cuenta abierta.";
        if (isShortageError(message)) {
          setShortageMessage(message);
        } else {
          setTabError(message);
          if (!(err instanceof NetworkError)) closePendingPrint();
        }
        // Solo una falla de red reintenta sola — un error de negocio real
        // (mesa duplicada, stock, etc.) se queda mostrado para que el
        // cajero lo resuelva a mano.
        setTabOfflineRetry(err instanceof NetworkError);
      }
    });
  }

  // Mismo patrón que el reintento de cobro en checkout-form.tsx.
  useEffect(() => {
    if (!tabOfflineRetry) return;
    const retry = () => handleLeaveOpen(tabRetryAllowShortageRef.current);
    const interval = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabOfflineRetry]);

  // Si el servidor exige autorización, abre el diálogo de PIN en vez de
  // mostrar el error; con PIN, un error (PIN incorrecto) se queda en el
  // diálogo. Regresa true si la corrección se aplicó.
  function handleCorrectionError(err: unknown, item: OpenTabItem, newQuantity: number | null, authorizingPin?: string) {
    const message = err instanceof Error ? err.message : "No se pudo corregir el producto.";
    if (authorizingPin !== undefined) {
      setAuthError(message);
    } else if (isAuthorizationRequiredError(message)) {
      setAuthPin("");
      setAuthError(null);
      setAuthRequest({ item, newQuantity, message });
    } else {
      setRegisteredError(message);
    }
  }

  async function handleRemoveRegistered(item: OpenTabItem, authorizingPin?: string): Promise<boolean> {
    setRegisteredError(null);
    setPendingItemId(item.id);
    try {
      const { removedItem } = await removeTabItem({ saleItemId: item.id, branchId, shiftId, employeeId, authorizingPin });
      onTabChanged();
      if (removedItem && activeTabId) {
        notify(`"${item.productName}" quitado.`, "info", {
          label: "Deshacer",
          onClick: async () => {
            try {
              await addItemsToTab({
                saleId: activeTabId,
                branchId,
                shiftId,
                employeeId,
                items: [removedItem],
              });
              onTabChanged();
            } catch (err) {
              setRegisteredError(err instanceof Error ? err.message : "No se pudo deshacer.");
            }
          },
        }, { placement: "catalogo" });
      }
      return true;
    } catch (err) {
      handleCorrectionError(err, item, null, authorizingPin);
      return false;
    } finally {
      setPendingItemId(null);
    }
  }

  async function handleAdjustRegistered(saleItemId: string, newQuantity: number, item: OpenTabItem, authorizingPin?: string): Promise<boolean> {
    setRegisteredError(null);
    if (newQuantity <= 0) return handleRemoveRegistered(item, authorizingPin);
    setPendingItemId(saleItemId);
    try {
      await updateTabItemQuantity({ saleItemId, branchId, shiftId, employeeId, quantity: newQuantity, authorizingPin });
      onTabChanged();
      notify(`${item.productName}: cantidad actualizada a ${newQuantity}.`);
      return true;
    } catch (err) {
      handleCorrectionError(err, item, newQuantity, authorizingPin);
      return false;
    } finally {
      setPendingItemId(null);
    }
  }

  function handleAuthorize() {
    if (!authRequest) return;
    const { item, newQuantity } = authRequest;
    setAuthError(null);
    startAuthorizing(async () => {
      const ok =
        newQuantity === null
          ? await handleRemoveRegistered(item, authPin)
          : await handleAdjustRegistered(item.id, newQuantity, item, authPin);
      if (ok) {
        setAuthRequest(null);
        setAuthPin("");
      }
    });
  }

  // El cobro y la cuenta se montan juntos y solo se oculta el que no está
  // en uso: así "Atrás" no borra lo capturado en el cobro (recibido,
  // propina, descuento — QA-028). En tablet el cobro va en el lugar del
  // catálogo y la cuenta sigue a la vista; en celular la reemplaza.
  const payOpen = checkoutOpen && !confirmationOpen;
  const showLayaway = payOpen && layawayMode && canLayaway;
  const showCheckout = payOpen && !layawayMode;
  const settings = useBusinessSettings();
  const shownLines = showLayaway ? layawayLines : lines;
  const stayTotal = showLayaway ? linesTotal(lines.filter((l) => !layawayLines.includes(l))) : 0;
  const pieces = shownLines.reduce((n, l) => n + l.quantity, 0);
  const cartSubtotal = subtotal();
  // Con promociones, cliente (cupones, puntos, mayoreo) o pedido en línea el
  // monto final sale al cobrar: se rotula "Subtotal" (auditoría UX-07).
  const discountsPending = promotionsActive || selectedCustomer !== null || onlineOrder !== null || activeTabId !== null;
  const taxIncluded = includedTax(cartSubtotal, settings);
  const groups = groupLinesByUnit(shownLines);
  const emptyButton = !confirmationOpen && lines.length > 0 && (
    <Button type="button" variant="ghost" className="h-11 px-2 text-base font-normal text-muted-foreground" onClick={emptyCart}>
      Vaciar
    </Button>
  );
  // Cuentas en espera: con la cuenta vacía también se listan abajo.
  const headerActions = !confirmationOpen && (
    <span className="ml-auto flex flex-shrink-0 items-center">
      <Button
        type="button"
        variant="ghost"
        className="h-11 gap-1.5 px-2 text-base font-normal text-muted-foreground"
        title="Cuentas en espera"
        aria-label={`Cuentas en espera${openTabs.length > 0 ? ` (${openTabs.length})` : ""}`}
        onClick={onShowOpenTabs}
      >
        <ClipboardList className="h-5 w-5" aria-hidden="true" />
        {openTabs.length > 0 && <span className="font-semibold tabular-nums text-foreground">{openTabs.length}</span>}
      </Button>
      {emptyButton}
    </span>
  );
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      {/* Celular: la cuenta ocupa toda la pantalla. */}
      <div
        className={cn(
          "min-h-14 flex-shrink-0 items-center gap-2 border-b border-border px-2 md:hidden",
          payOpen || confirmationOpen ? "hidden" : "flex"
        )}
      >
        <Button type="button" variant="ghost" className="h-11 w-11 px-0" onClick={onBack} aria-label="Seguir agregando">
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </Button>
        <p className="text-xl font-semibold">Cuenta</p>
        {headerActions}
      </div>
      <ReceiptPanel
        employeeId={employeeId}
        saleReceipt={lastReceipt}
        tabConfirmation={tabConfirmation}
        layawayReceipt={layawayReceipt}
        stillInCart={
          lines.length === 0
            ? null
            : `${lines.every((l) => l.businessUnit === "CAFE") ? "cafetería" : "la cuenta"} · ${formatCurrency(cartSubtotal)}`
        }
        onClose={closeConfirmation}
      />
      <div
        ref={accountRef}
        className={cn("min-h-0 flex-1", confirmationOpen ? "hidden" : payOpen && "hidden md:block")}
      >
    {/* Se recorre toda la columna (datos de la orden y productos) con Cobrar
        siempre a la vista abajo: con el domicilio abierto, dos zonas de
        scroll dejaban los productos en una rendija. */}
    <div
      className={cn(
        "flex h-full min-h-0 flex-col overflow-y-auto border-border md:border-l"
      )}
    >
      <div className="flex flex-shrink-0 flex-col gap-2 border-b border-border px-4 py-3">
        <div className="hidden min-h-11 items-center justify-between gap-2 md:flex">
          <h2 className="text-xl font-semibold">
            Cuenta{" "}
            {pieces > 0 && (
              <span className="text-base font-normal text-muted-foreground">{pluralize(pieces, "pieza")}</span>
            )}
          </h2>
          {headerActions}
        </div>
        {onlineOrder && (
          <p className="self-start rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium">Pedido {onlineOrder.folio}</p>
        )}
        <OrderBar employeeId={employeeId} allergenSuggestions={allergenSuggestions} />
        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          <span role="group" aria-label={`Atiende: ${employeeName}`}>
            Atiende: {employeeName}
          </span>
          <span data-testid="caja-abierta-por">Caja: {cashierName}</span>
        </p>
      </div>

      <div className="flex-1 px-4 py-3">
        {allergyConflicts.length > 0 && (
          <Alert variant="warning" className="mb-3">
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              Alergias de las mascotas de {selectedCustomer?.name}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {allergyConflicts.map((c) => (
                <li key={`${c.key}-${c.petName}`}>
                  {c.productName} contiene {c.allergens.join(", ")} (alergia de {c.petName})
                </li>
              ))}
            </ul>
            <p className="mt-1">Confirma con el cliente o quita el producto.</p>
          </Alert>
        )}
        {activeTabSummary && (
          <div className="mb-4 flex flex-col gap-2">
            {/* Salir deja la cuenta en espera tal cual y vuelve a una venta
                nueva; Cancelar la anula (motivo + PIN, igual que en Caja). */}
            {/* Cancelar (destructiva) queda separada de Salir, al extremo
                derecho y sin borde, para no tocarla por error (UX-05). */}
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-2">
              <p className="text-sm font-semibold">
                {activeTabSummary.tableNumber
                  ? orderType === "CONSUMO_LOCAL"
                    ? `Mesa ${activeTabSummary.tableNumber}`
                    : activeTabSummary.tableNumber
                  : "Cuenta en espera"}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => (lines.length > 0 ? setConfirmExitTab(true) : exitTab())}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Salir
              </Button>
              <div className="ml-auto">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() =>
                    setTabToCancel({
                      id: activeTabSummary.id,
                      status: "ABIERTA",
                      createdAt: "",
                      orderType,
                      tableNumber: activeTabSummary.tableNumber,
                      total: activeTabSummary.total,
                      tipAmount: 0,
                      employeeName: "",
                      paymentMethods: [],
                    })
                  }
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Cancelar cuenta
                </Button>
              </div>
            </div>
            <p className="text-sm font-semibold">Ya en la cuenta (confírmalo con el cliente)</p>
            {registeredError && <Alert variant="error">{registeredError}</Alert>}
            {activeTabSummary.items.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Todavía no hay nada registrado (se quitó todo) — la cuenta sigue abierta.
              </p>
            )}
            <ul className="flex flex-col">
              {activeTabSummary.items.map((item) => {
                const isPending = pendingItemId === item.id;
                return (
                  <AccountLine
                    key={item.id}
                    title={[item.productName, item.productVariantName, item.temperature && temperatureLabels[item.temperature]]
                      .filter(Boolean)
                      .join(" · ")}
                    amount={item.lineTotal}
                    conflict={conflictsByKey.get(item.id)}
                    options={item.modifierNames.join(", ")}
                    notes={item.notes}
                  >
                    <QuantityStepper
                      value={item.quantity}
                      min={0}
                      max={MAX_LINE_QUANTITY}
                      disabled={isPending}
                      itemName={`${item.productName} ${item.productVariantName}`}
                      removeLabel={`Quitar ${item.productName} ${item.productVariantName} de la cuenta`}
                      onDecrement={() => handleAdjustRegistered(item.id, item.quantity - 1, item)}
                      onIncrement={() => handleAdjustRegistered(item.id, item.quantity + 1, item)}
                    />
                  </AccountLine>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-2">
              {/* Pre-cuenta para mostrarle al cliente antes de cobrar — solo
                  lo ya registrado; la ronda actual hay que agregarla antes. */}
              <a
                href={`/pos/cuenta/${activeTabSummary.id}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (lines.length > 0) {
                    e.preventDefault();
                    setConfirmPrint(true);
                  }
                }}
                className="flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Imprimir cuenta
              </a>
              <p className="text-right text-sm text-muted-foreground tabular-nums">
                Ya registrado: {formatCurrency(activeTabSummary.total)}
              </p>
            </div>
            <div className="border-t border-border pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Ronda actual
            </div>
          </div>
        )}

        {lines.length === 0 && (
          <>
            {!activeTabId && <HeldTabsList tabs={openTabs} onShowAll={onShowOpenTabs} />}
            <p className="px-4 py-8 text-center text-base text-muted-foreground">
              {activeTabId ? "Toca un producto para agregarlo." : "Toca un producto para empezar la venta."}
            </p>
          </>
        )}

        {groups.map(({ unit, lines: unitLines }) => (
          <section key={unit ?? "sin-negocio"} aria-label={unit ? BUSINESS_UNIT_LABELS[unit] : "Otros productos"} className="mb-2">
            {unit && (
              <h3 className="flex justify-between pt-1 text-sm font-semibold text-muted-foreground">
                {BUSINESS_UNIT_LABELS[unit]}
                {groups.length > 1 && (
                  <span className="tabular-nums" data-testid="subtotal-negocio">
                    {formatCurrency(linesTotal(unitLines))}
                  </span>
                )}
              </h3>
            )}
            <ul>
              {unitLines.map((line) => {
                const cap = lineCap(line);
                // Tope por existencias de la pieza, no por el máximo por línea.
                const isUnique = line.maxQuantity === 1;
                const atStockCap = line.maxQuantity != null && line.quantity >= cap;
                const stockNote = isUnique ? "Pieza única" : atStockCap ? "Ya no quedan más" : piecesLabel(line.maxQuantity);
                return (
                  <AccountLine
                    key={line.lineId}
                    testId="linea-cuenta"
                    thumb={{ imageUrl: line.imageUrl, unit: line.businessUnit }}
                    title={
                      // "Pelota" en vez de "Pelota · Única".
                      !line.variantName || /^[uú]nica$/i.test(line.variantName.trim())
                        ? line.productName
                        : `${line.productName} · ${line.variantName}`
                    }
                    amount={lineUnitPrice(line) * line.quantity}
                    conflict={conflictsByKey.get(line.lineId)}
                    options={[
                      ...line.modifiers.map((m) => m.name),
                      ...line.extraIngredients.map((e) => `+ ${e.name} (${e.quantity} ${unitLabel(e.unit)})`),
                    ].join(", ")}
                    notes={line.notes}
                    hint={
                      <>
                        {stockNote && <span data-testid="linea-existencias">{stockNote}</span>}
                        {line.quantity > 1 && (
                          <span className="tabular-nums" data-testid="precio-unitario">
                            {formatCurrency(lineUnitPrice(line))} c/u
                          </span>
                        )}
                        {canEditLine(line) && (
                          <button
                            type="button"
                            onClick={() => onEditLine(line)}
                            aria-label={`Cambiar ${line.productName} ${line.variantName}`.trim()}
                            className="-ml-2 inline-flex min-h-11 items-center self-start rounded-xl px-2 text-base font-semibold text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            Cambiar
                          </button>
                        )}
                      </>
                    }
                  >
                    <QuantityStepper
                      value={line.quantity}
                      min={0}
                      max={cap}
                      hideIncrement={isUnique}
                      itemName={`${line.productName} ${line.variantName}`}
                      removeLabel={`Quitar ${line.productName} ${line.variantName}`}
                      onDecrement={() => {
                        if (line.quantity > 1) {
                          decrementLine(line.lineId);
                          return;
                        }
                        removeLine(line.lineId);
                        notify(
                          `"${line.productName}" quitado.`,
                          "info",
                          { label: "Deshacer", onClick: () => restoreLine(line) },
                          { placement: "catalogo" }
                        );
                      }}
                      onIncrement={() => incrementLine(line.lineId)}
                    />
                  </AccountLine>
                );
              })}
            </ul>
          </section>
        ))}
        {stayTotal > 0 && (
          <p className="flex justify-between gap-2 rounded-xl bg-muted px-3 py-2.5 text-base text-muted-foreground" data-testid="se-queda">
            Se queda en la cuenta
            <span className="tabular-nums">{formatCurrency(stayTotal)}</span>
          </p>
        )}
      </div>

      <div
        className={cn(
          "sticky bottom-0 z-10 flex-shrink-0 border-t border-border bg-card px-4 pb-4 pt-3",
          payOpen && "hidden"
        )}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-lg font-medium leading-6">
              {activeTabId ? "Subtotal de esta ronda" : discountsPending ? "Subtotal" : "Total"}
            </p>
            {discountsPending ? (
              <p className="text-sm text-muted-foreground">Descuentos y propina, al cobrar</p>
            ) : (
              taxIncluded > 0 && (
                <p className="text-sm text-muted-foreground tabular-nums">Incluye IVA {formatCurrency(taxIncluded)}</p>
              )
            )}
          </div>
          <span className="text-4xl font-bold tabular-nums tracking-tight" data-testid="total-cuenta">
            {formatCurrency(cartSubtotal)}
          </span>
        </div>
        {tabError && <Alert variant="error" className="mb-2">{tabError}</Alert>}
        {tabOfflineRetry && (
          <Alert variant="warning" className="mb-2">
            Sin conexión. Se envía solo al volver; no lo repitas.
          </Alert>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button
            className={cn("col-span-2 h-16 rounded-2xl text-xl font-semibold", posAccentClass)}
            disabled={lines.length === 0 && !activeTabId}
            data-shortcut="cobrar"
            onClick={() => {
              // A domicilio sin cliente o sin dirección: se avisa junto al
              // campo Cliente ahora, no después de capturar el pago.
              if (orderType === "DOMICILIO" && !activeTabId && (!selectedCustomer || !domicilioAddress.trim())) {
                setDomicilioError(
                  !selectedCustomer
                    ? "Para cobrar a domicilio, busca o crea al cliente."
                    : "Para cobrar a domicilio, captura el domicilio de entrega."
                );
                document.getElementById(!selectedCustomer ? "customer" : "domicilio-address")?.focus();
                return;
              }
              closeConfirmation();
              onCheckoutOpenChange(true);
            }}
          >
            Cobrar
          </Button>
          <Button
            variant="outline"
            className={cn("h-12 rounded-xl px-2 text-base font-semibold", !canLayaway && "col-span-2")}
            disabled={lines.length === 0 || isSavingTab}
            onClick={() => handleLeaveOpen()}
          >
            {isSavingTab ? "Guardando…" : activeTabId ? "Agregar a la cuenta" : "Dejar en espera"}
          </Button>
          {canLayaway && (
            <Button
              variant="outline"
              className="h-12 rounded-xl px-2 text-base font-semibold"
              onClick={() => {
                if (!selectedCustomer) {
                  setDomicilioError("Para apartar, busca o crea al cliente.");
                  document.getElementById("customer")?.focus();
                  return;
                }
                closeConfirmation();
                setLayawayMode(true);
                onCheckoutOpenChange(true);
              }}
            >
              Apartar
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={shortageMessage !== null}
        title="Insumos insuficientes"
        message={
          <>
            <p>{shortageMessage}</p>
            <p className="mt-2">Si continúas, el inventario de esos insumos quedará en negativo.</p>
          </>
        }
        confirmLabel="Registrar de todos modos"
        onConfirm={() => handleLeaveOpen(true)}
        onCancel={() => {
          setShortageMessage(null);
          closePendingPrint();
        }}
      />
      <ConfirmDialog
        open={confirmPrint}
        title="Imprimir cuenta"
        message={`¿Agregar ${lines.reduce((n, l) => n + l.quantity, 0) === 1 ? "este producto" : `estos ${lines.reduce((n, l) => n + l.quantity, 0)} productos`} a la cuenta y luego imprimir?`}
        confirmLabel="Agregar e imprimir"
        onConfirm={addRoundAndPrint}
        onCancel={() => setConfirmPrint(false)}
      />
      <ConfirmDialog
        open={confirmExitTab}
        title="¿Salir de la cuenta?"
        message="La cuenta sigue en espera con lo ya registrado, pero los productos de la ronda actual (sin agregar) se van a descartar."
        confirmLabel="Salir y descartar la ronda"
        destructive
        onConfirm={() => {
          setConfirmExitTab(false);
          exitTab();
        }}
        onCancel={() => setConfirmExitTab(false)}
      />
      <Dialog
        open={authRequest !== null}
        onOpenChange={(open) => {
          if (!open) setAuthRequest(null);
        }}
        title="Autorizar corrección"
      >
        {authRequest && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              handleAuthorize();
            }}
          >
            <p className="text-sm text-muted-foreground">
              {authRequest.newQuantity === null
                ? `Quitar "${authRequest.item.productName}" de la cuenta.`
                : `Bajar "${authRequest.item.productName}" de ${authRequest.item.quantity} a ${authRequest.newQuantity}.`}{" "}
              {authRequest.message.replace(/^[^:]*:\s*/, "")} Queda registrado en el detalle de la venta.
            </p>
            <div className="flex flex-col gap-1">
              <Label htmlFor="tab-correction-pin">PIN de quien autoriza</Label>
              <Input
                id="tab-correction-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={authPin}
                onChange={(e) => setAuthPin(e.target.value)}
                placeholder="PIN de un empleado con permiso"
              />
            </div>
            {authError && <Alert variant="error">{authError}</Alert>}
            <Button type="submit" variant="destructive" disabled={isAuthorizing || !authPin}>
              {isAuthorizing ? "Autorizando…" : "Autorizar"}
            </Button>
          </form>
        )}
      </Dialog>
      <CancelSaleDialog
        sale={tabToCancel}
        onOpenChange={(open) => {
          if (!open) setTabToCancel(null);
        }}
        branchId={branchId}
        shiftId={shiftId}
        employeeId={employeeId}
        onCancelled={() => exitTab("")}
      />
    </div>
      </div>
      <CheckoutForm
        open={showCheckout}
        branchId={branchId}
        shiftId={shiftId}
        employeeId={employeeId}
        activeTabSummary={activeTabSummary}
        selectedCustomer={selectedCustomer}
        domicilioAddress={domicilioAddress}
        domicilioOrigen={domicilioOrigen}
        onConfirmed={handleConfirmed}
        onCancel={() => onCheckoutOpenChange(false)}
        onPendingChange={handleChargingChange}
      />
      {showLayaway && (
        <LayawayPanel
          lines={layawayLines}
          customer={selectedCustomer}
          employeeId={employeeId}
          shiftId={shiftId}
          onCreated={handleLayawayCreated}
          onCancel={() => onCheckoutOpenChange(false)}
          onPendingChange={handleChargingChange}
        />
      )}
    </div>
  );
}

// En centavos enteros, como el subtotal del carrito (cart-store.ts).
function linesTotal(lines: CartLine[]) {
  return lines.reduce((cents, l) => cents + Math.round(lineUnitPrice(l) * l.quantity * 100), 0) / 100;
}

// Renglón de la cuenta: miniatura, nombre, importe, opciones, nota y (abajo)
// existencias o precio por pieza junto a la cantidad (children).
function AccountLine({
  title,
  amount,
  thumb,
  conflict,
  options,
  notes,
  hint,
  testId,
  children,
}: {
  title: string;
  amount: number;
  thumb?: { imageUrl: string | null; unit?: CartLine["businessUnit"] };
  // Alergias de las mascotas del cliente que chocan con este producto.
  conflict?: string[];
  options?: string;
  notes?: string | null;
  hint?: React.ReactNode;
  testId?: string;
  children: React.ReactNode;
}) {
  const Icon = thumb?.unit === "PET_SHOP" ? PawPrint : Coffee;
  return (
    <li
      data-testid={testId}
      className={cn(
        "flex gap-3 border-b py-3 last:border-b-0",
        conflict ? "-mx-2 rounded-xl border border-warning/60 bg-warning-muted px-2 last:border-b" : "border-border"
      )}
    >
      {thumb && (
        <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10">
          {thumb.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb.imageUrl} alt="" className="h-full w-full object-contain p-1" />
          ) : (
            <Icon className="h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2 text-base leading-5">
          <p className="min-w-0 break-words font-medium">{title}</p>
          <span className="flex-shrink-0 font-bold tabular-nums">{formatCurrency(amount)}</span>
        </div>
        {conflict && (
          <p className="flex items-center gap-1 text-sm font-medium text-warning">
            <TriangleAlert className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            Alergia — {conflict.join(" / ")}
          </p>
        )}
        {options && <p className="text-sm text-muted-foreground">{options}</p>}
        {notes && (
          <p className="line-clamp-2 break-words text-sm italic text-muted-foreground" title={notes}>
            “{notes}”
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col text-sm text-muted-foreground">{hint}</div>
          {children}
        </div>
      </div>
    </li>
  );
}
