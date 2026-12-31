"use client";

import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { Alert } from "@/components/ui/alert";
import { CustomerRewardsStrip } from "./customer-rewards-strip";
import { SegmentedControl, SegmentedButton } from "@/components/ui/segmented-control";
import { FieldError } from "@/components/ui/field-error";
import { includedTax, PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { useEffect, useRef, useState, useTransition } from "react";
import { PaymentMethod, DiscountType, ManualDiscountReason } from "@prisma/client";
import type { DomicilioOrigen } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronLeft, Delete, Trash2, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn, formatCurrency, posAccentClass } from "@/lib/utils";
import {
  createSale as createSaleAction,
  closeTab as closeTabAction,
  previewSaleTotal as previewSaleTotalAction,
  previewDiscountCode as previewDiscountCodeAction,
  previewPointsRedemption as previewPointsRedemptionAction,
  type AppliedPromotion,
  type OpenTabDetail,
  type StockShortage,
  lookupVoucher as lookupVoucherAction,
} from "@/actions/pos";
import {
  findDiscountCodeByCode as findDiscountCodeByCodeAction,
  listCustomerCoupons as listCustomerCouponsAction,
  type FoundDiscountCode,
} from "@/actions/discounts";
import { updateCustomer as updateCustomerAction } from "@/actions/customers";
import type { CustomerOption } from "@/lib/customers";
import { useCartStore, cartLineToSaleItemInput, lineUnitPrice } from "./cart-store";
import { useOrderCustomerStore } from "./order-customer-store";
import { suggestedCashAmounts } from "@/lib/cash-count";
import { CASH_KEYS, isCashKey, pressCashKey } from "@/lib/cash-keypad";
import { cafeShare, cafeTipBase, hasCafeLines, isHighTip as isHighTipFor, tipForPercent, type TipDiscount, type TipLine } from "@/lib/tips";
import { saleFolio } from "@/lib/folio";
import { saleWhatsAppHref } from "@/lib/sale-whatsapp";
import { isTypingTarget } from "@/lib/pos-quick";
import { withActionErrors, NetworkError } from "@/lib/action-result";
import { randomId } from "@/lib/id";
import { describePieceShortage } from "@/lib/stock";
import type { WalletSummary } from "@/lib/loyalty-wallet";
import type { RedeemQuote } from "@/lib/loyalty-redeem-shared";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createSale = withActionErrors(createSaleAction);
const closeTab = withActionErrors(closeTabAction);
const previewSaleTotal = withActionErrors(previewSaleTotalAction);
const findDiscountCodeByCode = withActionErrors(findDiscountCodeByCodeAction);
const listCustomerCoupons = withActionErrors(listCustomerCouponsAction);
const previewDiscountCode = withActionErrors(previewDiscountCodeAction);
const previewPointsRedemption = withActionErrors(previewPointsRedemptionAction);
const updateCustomer = withActionErrors(updateCustomerAction);
const lookupVoucher = withActionErrors(lookupVoucherAction);


const discountModes = [
  { value: "NINGUNO", label: "Sin descuento" },
  { value: "CODIGO", label: "Código" },
  { value: "MANUAL", label: "Manual" },
] as const;
// PUNTOS se elige desde el recuadro de recompensas del cliente.
type DiscountMode = (typeof discountModes)[number]["value"] | "PUNTOS";

const discountTypeLabels: Record<DiscountType, string> = {
  PORCENTAJE: "% porcentaje",
  MONTO_FIJO: "monto fijo",
  PRECIO_FINAL: "precio final",
};

const manualDiscountReasonLabels: Record<ManualDiscountReason, string> = {
  GIVEAWAY: "Regalo",
  CORTESIA: "Cortesía",
  DESCUENTO_EMPLEADO: "Descuento de empleado",
  OTRO: "Otro",
};

// Mismo cálculo que computeDiscount en actions/pos.ts — solo para mostrar
// una vista previa en el cliente, el servidor es quien decide de verdad.
function previewDiscountAmount(type: DiscountType, value: number, subtotal: number): number {
  switch (type) {
    case "PORCENTAJE":
      return (subtotal * value) / 100;
    case "MONTO_FIJO":
      return value;
    case "PRECIO_FINAL":
      return subtotal - value;
  }
}

// Lo que CartPanel muestra después de cobrar — sobre todo el cambio a
// entregar, que antes desaparecía en cuanto se registraba la venta.
export type SaleReceipt = {
  saleId: string;
  total: number;
  // Uno o varios métodos (pago dividido, D8) — amount de cada uno.
  payments: { method: PaymentMethod; amount: number; tipAmount?: number }[];
  // Efectivo recibido y cambio total — null si no hubo efectivo con monto
  // recibido capturado (en pago dividido, suma de los renglones en efectivo).
  cashReceived: number | null;
  change: number | null;
  // IVA contenido (Configuración → Impuestos); 0 si no se desglosa.
  taxIncluded: number;
  // Pago dividido: el número grande es el total, no el cambio.
  // Puntos del cliente que se usaron para pagar (0 si ninguno).
  pointsUsed: number;
  split: boolean;
  // "Enviar por WhatsApp"; null si el cliente no tiene teléfono.
  whatsAppHref: string | null;
};

// "Pelota" en vez de "Pelota · Única".
function receiptItemName(product: string, variant: string) {
  return !variant || /^[uú]nica$/i.test(variant.trim()) ? product : `${product} · ${variant}`;
}

// Cobro en el lugar del catálogo, con la cuenta a la vista (rediseño del POS,
// fase 5). Son dos piezas del mismo formulario: el panel (en tablet, encima
// del catálogo; en celular, toda la pantalla) y el pie con el total y el
// botón, que ocupa el pie de la columna de la cuenta.
// El cliente/domicilio ya no se capturan aquí — CartPanel los pasa como
// prop porque CustomerPicker (un hermano) los captura más arriba, junto
// al selector de tipo de venta.
export function CheckoutForm({
  open,
  branchId,
  shiftId,
  employeeId,
  activeTabSummary,
  selectedCustomer,
  domicilioAddress,
  domicilioOrigen,
  onConfirmed,
  onCancel,
  onPendingChange,
}: {
  // Visible: el formulario no se desmonta al volver con "Atrás"; al abrirse
  // se vuelve a pedir el total y los faltantes (una pieza única pudo
  // venderse en otra caja mientras se armaba la cuenta).
  open: boolean;
  branchId: string;
  shiftId: string;
  employeeId: string;
  activeTabSummary: OpenTabDetail | null;
  selectedCustomer: CustomerOption | null;
  domicilioAddress: string;
  domicilioOrigen: DomicilioOrigen;
  onConfirmed: (receipt: SaleReceipt) => void;
  onCancel: () => void;
  // Mientras se registra la venta la cuenta no se puede tocar.
  onPendingChange?: (pending: boolean) => void;
}) {
  const { lines, subtotal, clear, orderType, tableNumber, activeTabId, onlineOrder } = useCartStore();
  const activeTabBaseTotal = activeTabSummary?.total;
  const pricingCustomerId = selectedCustomer?.id ?? activeTabSummary?.customer?.id ?? undefined;
  // Configuración → Cobro / Descuentos / Impuestos.
  const settings = useBusinessSettings();
  const paymentMethods = settings.paymentMethods.map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] }));
  const [method, setMethod] = useState<PaymentMethod>(settings.paymentMethods[0] ?? "EFECTIVO");
  const [transferNote, setTransferNote] = useState("");
  // Pago dividido (D8, "split-payment flow") — por default la cuenta se
  // cobra completa con un solo método, como siempre; "Dividir"
  // cambia a una lista de pagos — pensado tanto para quien usa dos métodos
  // como para una mesa donde cada quien paga su parte: `amount` es la
  // parte de la cuenta (sin propina) y cada renglón deja su propia
  // propina. Las partes deben sumar exacto el total. Cada renglón en
  // efectivo puede capturar lo recibido para calcular su propio cambio
  // (vacío = se recibió exacto).
  type SplitRow = {
    id: string;
    method: PaymentMethod;
    amount: string;
    tipMode: "NINGUNA" | "PORCENTAJE" | "MONTO";
    tipPercent: number;
    tipCustom: string;
    received: string;
  };
  const [splitRows, setSplitRows] = useState<SplitRow[] | null>(null);
  const isSplit = splitRows !== null;

  // El subtotal "de verdad" de esta ronda — lo que sumaría quantity×precio
  // del lado del cliente NO refleja Paquetes/2x1/Día temático (esas
  // promociones solo se resuelven server-side, ver resolveSaleItems/
  // applyPromotions en actions/pos.ts), así que se revalida contra el
  // servidor cada vez que cambia el carrito. Mientras carga, se usa la
  // suma naive como mejor estimado visual, pero "Confirmar venta" se
  // deshabilita hasta tener el valor real — cobrar con un monto que no
  // coincida haría que createSale rechace la venta.
  const [verifiedSubtotal, setVerifiedSubtotal] = useState<number | null>(null);
  // Base para el descuento de código/manual de ESTA ronda — excluye lo
  // que ya haya recibido una promoción automática (mismo criterio que
  // discountableSubtotal en el servidor, para que la vista previa no
  // "regale" un descuento extra sobre una línea ya promocionada). En una
  // cuenta abierta con rondas previas, esto solo cubre la ronda actual —
  // si el combo se compone con el total ya acumulado, el servidor igual
  // valida el monto exacto al cobrar y rechaza un desajuste con seguridad.
  const [verifiedDiscountableSubtotal, setVerifiedDiscountableSubtotal] = useState<number | null>(null);
  const [appliedPromotions, setAppliedPromotions] = useState<AppliedPromotion[]>([]);
  // Cupón que el cliente usó al pedir en línea: ya viene aplicado y el
  // pedido no admite otro descuento.
  const [orderCoupon, setOrderCoupon] = useState<{ label: string; amount: number; scope: TipDiscount["scope"] } | null>(null);
  // Líneas de esta ronda según el servidor (con promociones y mayoreo): base
  // de la propina. null = todavía no se calculan.
  const [roundTipLines, setRoundTipLines] = useState<TipLine[] | null>(null);
  // Insumos que no alcanzan para esta ronda — se advierte y solo se cobra
  // si el cajero confirma "vender de todos modos" (QA-003).
  const [shortages, setShortages] = useState<StockShortage[]>([]);
  // Configuración → Inventario: si este empleado puede vender con faltantes.
  const [canOverrideShortage, setCanOverrideShortage] = useState(true);
  // Id del intento de cobro: se reutiliza en reintentos (p. ej. tras un
  // corte de red) para que el servidor nunca registre la venta dos veces;
  // se renueva si cambia la cuenta o después de cobrar.
  const requestIdRef = useRef<string | null>(null);
  // Si se cayó la red a medio cobro, se reintenta solo (mismo
  // clientRequestId, nunca duplica) hasta que entre o se edite el
  // carrito — ver el useEffect de offlineRetry más abajo.
  const [offlineRetry, setOfflineRetry] = useState(false);
  useEffect(() => {
    requestIdRef.current = null;
    setOfflineRetry(false);
  }, [lines]);
  const [allowShortage, setAllowShortage] = useState(false);
  // Zona A: desglose del Total (plegado por defecto). Zona E: cupón o
  // descuento (plegado; ver adjustVisible).
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  // El servidor rechazó la cuenta al calcularla (producto dado de baja,
  // falta un vaso o una conversión…): sin esto el botón se quedaba en
  // "Calculando…" sin decir por qué (auditoría 21/12/2026).
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (lines.length === 0) {
      setVerifiedSubtotal(0);
      setVerifiedDiscountableSubtotal(0);
      setAppliedPromotions([]);
      setShortages([]);
      setOrderCoupon(null);
      setRoundTipLines([]);
      return;
    }
    let cancelled = false;
    setIsPreviewLoading(true);
    setPreviewError(null);
    // Con cliente (o el de la cuenta abierta): si es mayorista, precio de
    // mayoreo — el mismo que se cobra en createSale/closeTab.
    previewSaleTotal(employeeId, lines.map(cartLineToSaleItemInput), onlineOrder?.id, pricingCustomerId)
      .then(
        ({
          subtotal: serverSubtotal,
          discountableSubtotal,
          appliedPromotions: promos,
          shortages: missing,
          canOverrideShortage: canOverride,
          orderCoupon: coupon,
          tipLines,
        }) => {
          if (!cancelled) {
            setVerifiedSubtotal(serverSubtotal);
            setVerifiedDiscountableSubtotal(discountableSubtotal);
            setAppliedPromotions(promos);
            setShortages(missing);
            setCanOverrideShortage(canOverride);
            setOrderCoupon(coupon);
            setRoundTipLines(tipLines);
            if (coupon) {
              setDiscountMode("NINGUNO");
              resetDiscountState();
            }
          }
        }
      )
      .catch((err) => {
        if (!cancelled) {
          setVerifiedSubtotal(null);
          setVerifiedDiscountableSubtotal(null);
          setRoundTipLines(null);
          // Sin red no es un error de la cuenta: el aviso de conexión ya lo dice.
          if (!(err instanceof NetworkError)) {
            setPreviewError(err instanceof Error ? err.message : "No se pudo calcular el total de la cuenta.");
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, employeeId, open, onlineOrder?.id, pricingCustomerId]);

  const [discountMode, setDiscountMode] = useState<DiscountMode>("NINGUNO");
  const [codeInput, setCodeInput] = useState("");
  const [resolvedCode, setResolvedCode] = useState<FoundDiscountCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isCheckingCode, startCheckingCode] = useTransition();
  // Monto exacto del cupón según el servidor (previewDiscountCode): los
  // cupones de un solo negocio o de producto gratis dependen de qué líneas
  // trae la cuenta. null mientras se calcula.
  const [codeAmount, setCodeAmount] = useState<number | null>(null);
  const [isCodeAmountLoading, setIsCodeAmountLoading] = useState(false);
  useEffect(() => {
    setCodeAmount(null);
    if (discountMode !== "CODIGO" || !resolvedCode) return;
    let cancelled = false;
    setIsCodeAmountLoading(true);
    previewDiscountCode({
      employeeId,
      discountCodeId: resolvedCode.id,
      customerId: selectedCustomer?.id,
      items: lines.map(cartLineToSaleItemInput),
      tabId: activeTabId ?? undefined,
      onlineOrderId: onlineOrder?.id,
    })
      .then(({ amount }) => {
        if (!cancelled) {
          setCodeAmount(amount);
          setCodeError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setCodeError(err instanceof Error ? err.message : "No se pudo calcular el descuento.");
      })
      .finally(() => {
        if (!cancelled) setIsCodeAmountLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // activeTabSummary: quitar o ajustar algo ya registrado en la cuenta
    // retomada cambia el descuento aunque el carrito no se mueva.
  }, [discountMode, resolvedCode, lines, activeTabId, activeTabSummary, selectedCustomer?.id, employeeId, onlineOrder?.id]);

  // Cupones personales del cliente seleccionado (bienvenida, recompensas
  // de nivel): se ofrecen para aplicarlos con un toque.
  const [customerCoupons, setCustomerCoupons] = useState<FoundDiscountCode[]>([]);
  const customerVerified = useOrderCustomerStore((s) => s.customerVerified);
  const setCustomerVerified = useOrderCustomerStore((s) => s.setCustomerVerified);
  useEffect(() => {
    setCustomerCoupons([]);
    if (!selectedCustomer) return;
    let cancelled = false;
    listCustomerCoupons({ employeeId, customerId: selectedCustomer.id })
      .then((coupons) => {
        if (!cancelled) setCustomerCoupons(coupons);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedCustomer, employeeId]);

  // Saldo de puntos del cliente y cuánto puede usar en esta cuenta (topes
  // de Administración → Lealtad). El servidor lo vuelve a calcular al cobrar.
  const [pointsInfo, setPointsInfo] = useState<{ wallet: WalletSummary; quotes: RedeemQuote[] } | null>(null);
  const [isPointsLoading, setIsPointsLoading] = useState(false);
  const pointsCustomerRef = useRef<string | null>(null);
  useEffect(() => {
    // Con el mismo cliente se conserva lo anterior mientras llega lo nuevo:
    // si no, la franja desaparece y el teclado brinca.
    if (pointsCustomerRef.current !== (selectedCustomer?.id ?? null)) setPointsInfo(null);
    pointsCustomerRef.current = selectedCustomer?.id ?? null;
    if (!selectedCustomer || !open) return;
    let cancelled = false;
    setIsPointsLoading(true);
    previewPointsRedemption({
      employeeId,
      customerId: selectedCustomer.id,
      items: lines.map(cartLineToSaleItemInput),
      tabId: activeTabId ?? undefined,
      onlineOrderId: onlineOrder?.id,
    })
      .then((info) => {
        if (!cancelled) setPointsInfo(info);
      })
      .catch(() => {
        if (!cancelled) setPointsInfo(null);
      })
      .finally(() => {
        if (!cancelled) setIsPointsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomer, lines, activeTabId, activeTabSummary, employeeId, onlineOrder?.id, open]);
  const pointsQuotes = pointsInfo?.quotes ?? [];
  const pointsUsable = pointsQuotes.reduce((sum, q) => sum + Math.round(q.amount * 100), 0) / 100;
  const pointsUsablePoints = pointsQuotes.reduce((sum, q) => sum + q.points, 0);
  const walletUnits = (pointsInfo?.wallet.units ?? []).filter((u) => u.points !== 0);
  // Si la cuenta cambia y ya no alcanza, se quita el canje.
  useEffect(() => {
    if (discountMode === "PUNTOS" && !isPointsLoading && pointsUsable <= 0) setDiscountMode("NINGUNO");
  }, [discountMode, isPointsLoading, pointsUsable]);
  // Otro cliente: sus recompensas no son las del anterior.
  const rewardApplied =
    discountMode === "PUNTOS"
      ? "PUNTOS"
      : discountMode === "CODIGO"
        ? (customerCoupons.find((c) => c.id === resolvedCode?.id)?.id ?? null)
        : null;
  const rewardAppliedRef = useRef(rewardApplied);
  const rewardCustomerRef = useRef(selectedCustomer?.id ?? null);
  useEffect(() => {
    const customerId = selectedCustomer?.id ?? null;
    if (rewardCustomerRef.current !== customerId && rewardAppliedRef.current) {
      setDiscountMode("NINGUNO");
      setCodeInput("");
      setResolvedCode(null);
      setCodeError(null);
    }
    rewardCustomerRef.current = customerId;
  }, [selectedCustomer?.id]);
  useEffect(() => {
    rewardAppliedRef.current = rewardApplied;
  }, [rewardApplied]);

  function applyCustomerCoupon(coupon: FoundDiscountCode) {
    setDiscountMode("CODIGO");
    setCodeInput(coupon.code);
    setCodeError(null);
    setResolvedCode(coupon);
  }

  const [manualType, setManualType] = useState<DiscountType>("PORCENTAJE");
  const [manualValue, setManualValue] = useState("0");
  const [manualReason, setManualReason] = useState<ManualDiscountReason>("CORTESIA");
  const [authorizingPin, setAuthorizingPin] = useState("");

  const [tipMode, setTipMode] = useState<"NINGUNA" | "PORCENTAJE" | "MONTO">("NINGUNA");
  const [tipPercent, setTipPercent] = useState(settings.tipPercents[0] ?? 10);
  const [tipCustom, setTipCustom] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  // "Exacto" o un billete sugerido: la siguiente cifra empieza de nuevo.
  const [cashPreset, setCashPreset] = useState(false);
  function presetCash(amount: number) {
    setCashReceived(amount.toFixed(2));
    setCashPreset(true);
  }
  function typeCash(key: string) {
    setCashReceived(pressCashKey(cashReceived, key, cashPreset));
    setCashPreset(false);
  }
  const [confirmHighTip, setConfirmHighTip] = useState(false);

  const [error, setError] = useState<string | null>(null);
  // El formulario se oculta (no se desmonta) al volver con "Atrás", así
  // que lo capturado sobrevive a propósito (fase4-ux: "regresar del cobro
  // no pierde lo capturado"). Pero si la cuenta cambió mientras tanto,
  // "Recibido" y el error ya son de otra cuenta: con $141 capturados para
  // una venta de $26 el POS mostraba "Cambio a entregar $115.00"
  // (auditoría 10/12/2026, H2). Se limpian solo en ese caso.
  const accountSignature = [
    orderType,
    activeTabId ?? "",
    onlineOrder?.id ?? "",
    ...lines.map((l) => `${l.lineId}:${l.quantity}`),
  ].join("|");
  const capturedForAccountRef = useRef(accountSignature);
  useEffect(() => {
    if (capturedForAccountRef.current === accountSignature) return;
    capturedForAccountRef.current = accountSignature;
    setCashReceived("");
    setCashPreset(false);
    setError(null);
    // Los pagos divididos también eran de la cuenta anterior: sus montos ya
    // no suman el total nuevo (rediseño UX fase 3).
    setSplitRows(null);
  }, [accountSignature]);
  const [isPending, startTransition] = useTransition();
  useEffect(() => {
    onPendingChange?.(isPending);
  }, [isPending, onPendingChange]);
  // Vale de saldo a favor (devoluciones, ver lib/vouchers.ts).
  const [voucher, setVoucher] = useState<{ code: string; balance: number } | null>(null);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  // Apartado o pedido pagado en línea: el vale con lo ya pagado se aplica
  // solo, una vez por pedido (si se quita, no se vuelve a poner).
  const prepaidApplied = useRef<string | null>(null);
  useEffect(() => {
    const prepaid = onlineOrder?.prepaid;
    if (!open || !onlineOrder || !prepaid || prepaidApplied.current === onlineOrder.id) return;
    prepaidApplied.current = onlineOrder.id;
    if (prepaid.paid > 0) {
      setVoucher({ code: prepaid.voucherCode, balance: prepaid.paid });
      setSplitRows(null);
    }
  }, [open, onlineOrder]);
  async function applyVoucher() {
    setVoucherError(null);
    setVoucherLoading(true);
    try {
      setVoucher(await lookupVoucher({ employeeId, code: voucherInput }));
      setVoucherInput("");
      setVoucherOpen(false);
      // Los pagos divididos ya capturados eran sobre el total sin vale.
      setSplitRows(null);
    } catch (err) {
      setVoucherError(err instanceof Error ? err.message : "No se pudo validar el vale.");
    } finally {
      setVoucherLoading(false);
    }
  }

  const rawSubtotal = (verifiedSubtotal ?? subtotal()) + (activeTabBaseTotal ?? 0);
  // Base del descuento: lo "descontable" de esta ronda + lo ya acumulado
  // de rondas previas de la cuenta (que el servidor trata como
  // descontable en su totalidad hasta que se re-deriva al cerrar — ver
  // computeDiscountableSubtotal — así que activeTabBaseTotal se suma tal
  // cual, igual que antes).
  const discountableBase = (verifiedDiscountableSubtotal ?? subtotal()) + (activeTabBaseTotal ?? 0);
  const discountPreview = orderCoupon
    ? orderCoupon.amount
    : discountMode === "CODIGO" && resolvedCode
      ? codeAmount ?? (resolvedCode.scoped ? 0 : previewDiscountAmount(resolvedCode.type, resolvedCode.value, discountableBase))
      : discountMode === "MANUAL"
        ? previewDiscountAmount(manualType, Number(manualValue) || 0, discountableBase)
        : discountMode === "PUNTOS"
          ? pointsUsable
          : 0;
  const discountName = orderCoupon
    ? `Cupón ${orderCoupon.label}`
    : discountMode === "PUNTOS"
      ? "Puntos"
      : discountMode === "CODIGO" && resolvedCode
        ? `Cupón ${resolvedCode.label}`
        : "Descuento";
  // Poner o quitar un descuento cambia el total: lo recibido se captura otra
  // vez para no dar mal el cambio.
  const capturedForDiscountRef = useRef(discountPreview);
  useEffect(() => {
    if (capturedForDiscountRef.current === discountPreview) return;
    capturedForDiscountRef.current = discountPreview;
    setCashReceived("");
    setCashPreset(false);
    setSplitRows((prev) => prev && prev.map((row) => ({ ...row, received: "" })));
  }, [discountPreview]);
  const total = Math.max(0, Math.round((rawSubtotal - discountPreview) * 100) / 100);
  const totalCents = Math.round(total * 100);
  // Vale de saldo a favor (devoluciones): paga parte o todo el total, nunca
  // la propina. Lo demás se cobra como siempre (dueTotal).
  const voucherApplied = voucher ? Math.min(Math.round(voucher.balance * 100), totalCents) / 100 : 0;
  const dueTotal = Math.round((total - voucherApplied) * 100) / 100;
  const dueCents = Math.round(dueTotal * 100);

  // Propina solo sobre lo que se cobra de cafetería (lib/tips.ts).
  const tipLines: TipLine[] = [
    ...(activeTabSummary?.items ?? []).map((item) => ({
      unit: item.businessUnit,
      amount: item.lineTotal,
      productVariantId: item.productVariantId,
      discountable: item.discountable,
      isDelivery: item.isDelivery,
    })),
    ...(roundTipLines ??
      lines.map((line) => ({
        unit: line.businessUnit ?? ("CAFE" as const),
        amount: lineUnitPrice(line) * line.quantity,
        productVariantId: line.productVariantId,
        discountable: true,
      }))),
  ];
  const hasCafe = hasCafeLines(tipLines);
  const tipBase = cafeTipBase(tipLines, {
    amount: discountPreview,
    scope: orderCoupon ? orderCoupon.scope : discountMode === "CODIGO" ? resolvedCode?.scope : null,
    points:
      !orderCoupon && discountMode === "PUNTOS" ? Object.fromEntries(pointsQuotes.map((q) => [q.unit, q.amount])) : null,
  });
  // Se quitó el café: la propina vuelve a cero.
  useEffect(() => {
    if (hasCafe) return;
    setTipMode("NINGUNA");
    setTipCustom("");
    setConfirmHighTip(false);
    setSplitRows((prev) => prev && prev.map((row) => ({ ...row, tipMode: "NINGUNA", tipCustom: "" })));
  }, [hasCafe]);

  // Pago dividido: cada renglón es "la parte" de una persona (sin propina)
  // más su propia propina — las partes suman el total de la cuenta y las
  // propinas se suman encima.
  function splitRowBaseCents(row: SplitRow) {
    return Math.round((Number(row.amount) || 0) * 100);
  }
  // La cafetería que le toca a esa persona, en proporción a lo que paga.
  function splitRowCafe(row: SplitRow) {
    return cafeShare(tipBase, splitRowBaseCents(row) / 100, dueTotal);
  }
  function splitRowTipCents(row: SplitRow) {
    if (!hasCafe) return 0;
    if (row.tipMode === "PORCENTAJE") return tipForPercent(splitRowCafe(row), row.tipPercent) * 100;
    if (row.tipMode === "MONTO") return Math.max(0, Math.round((Number(row.tipCustom) || 0) * 100));
    return 0;
  }
  function splitRowTotalCents(row: SplitRow) {
    return splitRowBaseCents(row) + splitRowTipCents(row);
  }
  const splitTipCents = (splitRows ?? []).reduce((sum, row) => sum + splitRowTipCents(row), 0);

  const tipValue = !hasCafe
    ? 0
    : isSplit
      ? splitTipCents / 100
      : tipMode === "PORCENTAJE"
        ? tipForPercent(tipBase, tipPercent)
        : tipMode === "MONTO"
          ? Math.max(0, Math.round((Number(tipCustom) || 0) * 100) / 100)
          : 0;
  const totalToCollect = Math.round((dueTotal + tipValue) * 100) / 100;
  // Propina mayor al umbral (por defecto, la mitad de lo de cafetería): casi
  // siempre es un error de captura (ej. 100000 en vez de 100) — se pide
  // confirmarla (QA-028). Umbral en Configuración → Cobro. En pago
  // dividido se revisa contra la parte de cada persona.
  const isHighTip = isSplit
    ? (splitRows ?? []).some((row) =>
        isHighTipFor(splitRowTipCents(row) / 100, splitRowCafe(row), settings.highTipThresholdPercent)
      )
    : isHighTipFor(tipValue, tipBase, settings.highTipThresholdPercent);
  const taxIncluded = includedTax(total, settings);
  const cashReceivedCents = Math.round((Number(cashReceived) || 0) * 100);
  const payWithSuggestions = suggestedCashAmounts(totalToCollect, 2);
  // H5: un monto negativo no "falta": es un error de captura.
  const isNegativeAmount = (value: string) => value.trim() !== "" && Number(value) < 0;
  const cashReceivedNegative = isNegativeAmount(cashReceived);
  const splitHasNegative = (splitRows ?? []).some((r) => isNegativeAmount(r.amount) || isNegativeAmount(r.received));
  const totalToCollectCents = Math.round(totalToCollect * 100);
  const splitAssignedCents = (splitRows ?? []).reduce((sum, row) => sum + splitRowBaseCents(row), 0);
  const splitRemainingCents = dueCents - splitAssignedCents;
  // Cambio de un renglón en efectivo (sobre su parte + su propina): null si
  // no aplica (otro método o no se capturó lo recibido), negativo si lo
  // recibido no alcanza.
  function splitRowChangeCents(row: SplitRow): number | null {
    if (row.method !== "EFECTIVO" || row.received.trim() === "") return null;
    return Math.round((Number(row.received) || 0) * 100) - splitRowTotalCents(row);
  }
  const splitChangeCents = (splitRows ?? []).reduce((sum, row) => sum + Math.max(0, splitRowChangeCents(row) ?? 0), 0);
  const splitHasInsufficientCash = (splitRows ?? []).some((row) => (splitRowChangeCents(row) ?? 0) < 0);
  const splitCashRows = (splitRows ?? []).filter((row) => row.method === "EFECTIVO" && row.received.trim() !== "");

  // Mismas reglas que valida computeDiscount en el servidor — aquí solo
  // para avisar antes de intentar cobrar (antes se podía capturar 150% y
  // el botón seguía habilitado con un total de $0.00).
  const manualValueNumber = Number(manualValue) || 0;
  const manualDiscountError =
    discountMode !== "MANUAL"
      ? null
      : manualValueNumber < 0
        ? "El valor no puede ser negativo."
        : manualType === "PORCENTAJE" && manualValueNumber > 100
          ? "El porcentaje no puede ser mayor a 100%."
          : manualType === "MONTO_FIJO" && manualValueNumber > discountableBase
            ? "El descuento no puede ser mayor al subtotal."
            : manualType === "PRECIO_FINAL" && manualValueNumber > rawSubtotal
              ? "El precio final no puede ser mayor al subtotal."
              : settings.maxManualDiscountPercent !== null &&
                  discountPreview > (discountableBase * settings.maxManualDiscountPercent) / 100 + 0.005
                ? `El descuento manual no puede pasar del ${settings.maxManualDiscountPercent}% del subtotal.`
                : null;

  function resetDiscountState() {
    setCodeInput("");
    setResolvedCode(null);
    setCodeError(null);
    setManualValue("0");
    setAuthorizingPin("");
  }

  function newSplitRow(amount: string, rowMethod: PaymentMethod = paymentMethods[0]?.value ?? "EFECTIVO"): SplitRow {
    return {
      id: randomId(),
      method: rowMethod,
      amount,
      tipMode: "NINGUNA",
      tipPercent: settings.tipPercents[0] ?? 10,
      tipCustom: "",
      received: "",
    };
  }
  function startSplitPayment() {
    if (isSplit) return;
    // La propina pasa a capturarse por persona.
    setTipMode("NINGUNA");
    setTipCustom("");
    setSplitRows([newSplitRow(dueTotal > 0 ? dueTotal.toFixed(2) : "", method)]);
  }
  function pickMethod(value: PaymentMethod | "DIVIDIR") {
    if (value === "DIVIDIR") return startSplitPayment();
    setSplitRows(null);
    setMethod(value);
  }
  function addSplitRow() {
    // El nuevo renglón se prellena con lo que falta por asignar.
    const remaining = splitRemainingCents > 0 ? (splitRemainingCents / 100).toFixed(2) : "";
    setSplitRows((prev) => [...(prev ?? []), newSplitRow(remaining)]);
  }
  // "Partes iguales": reparte el total entre N personas; los centavos que
  // no se dividen exacto van a las primeras partes (nunca se pierden).
  const [equalParts, setEqualParts] = useState("2");
  function splitEqually() {
    const n = Math.max(1, Math.min(50, Math.floor(Number(equalParts) || 0)));
    const base = Math.floor(dueCents / n);
    const extra = dueCents - base * n;
    setSplitRows((prev) =>
      Array.from({ length: n }, (_, i) => {
        // Conserva método/propina de los renglones que ya existían.
        const existing = prev?.[i];
        const amount = ((base + (i < extra ? 1 : 0)) / 100).toFixed(2);
        return existing ? { ...existing, amount } : newSplitRow(amount);
      })
    );
  }
  function updateSplitRow(id: string, patch: Partial<SplitRow>) {
    setSplitRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }
  function removeSplitRow(id: string) {
    setSplitRows((prev) => (prev ?? []).filter((r) => r.id !== id));
  }

  function handleCheckCode() {
    setCodeError(null);
    setResolvedCode(null);
    startCheckingCode(async () => {
      try {
        const found = await findDiscountCodeByCode({
          employeeId,
          code: codeInput,
          customerId: selectedCustomer?.id,
        });
        setResolvedCode(found);
      } catch (err) {
        setCodeError(err instanceof Error ? err.message : "No se pudo validar el código.");
      }
    });
  }

  // overrideShortage: el cajero tocó "Cobrar … de todos modos" (zona G) —
  // confirma la venta con faltantes de insumo.
  function handleConfirm(overrideShortage = false) {
    setError(null);
    const allowShortageNow = allowShortage || overrideShortage;
    if (overrideShortage) setAllowShortage(true);

    // "A domicilio" exige cliente (cambios sección POS) — sin cliente no
    // hay a quién entregarle ni datos de contacto si algo sale mal.
    if (orderType === "DOMICILIO" && !selectedCustomer) {
      setError("Busca o crea un cliente arriba antes de cobrar un pedido a domicilio.");
      return;
    }
    if (orderType === "DOMICILIO" && !domicilioAddress.trim()) {
      setError("Captura el domicilio de entrega (arriba, junto al cliente).");
      return;
    }

    if (!requestIdRef.current) requestIdRef.current = randomId();
    const clientRequestId = requestIdRef.current;

    startTransition(async () => {
      try {
        // Domicilio (punto 10): si el cliente ya existía pero cambió el
        // domicilio para esta entrega, se guarda de vuelta.
        if (
          orderType === "DOMICILIO" &&
          selectedCustomer &&
          domicilioAddress.trim() !== (selectedCustomer.address ?? "")
        ) {
          await updateCustomer({
            employeeId,
            customerId: selectedCustomer.id,
            name: selectedCustomer.name,
            // updateCustomer es parcial: solo cambia el domicilio, el resto
            // de los datos del cliente se conserva.
            address: domicilioAddress.trim(),
          });
        }

        const voucherPayments =
          voucher && voucherApplied > 0
            ? [{ method: "VALE" as PaymentMethod, amount: voucherApplied, tipAmount: 0, voucherCode: voucher.code }]
            : [];
        const payments = [
          ...voucherPayments,
          ...(isSplit
            ? splitRows!.map((row) => ({
                method: row.method,
                amount: splitRowTotalCents(row) / 100,
                tipAmount: splitRowTipCents(row) / 100,
              }))
            : totalToCollect > 0 || voucherPayments.length === 0
              ? [
                  {
                    method,
                    amount: totalToCollect,
                    // Con vale son dos pagos: la propina se indica por renglón.
                    ...(voucherPayments.length > 0 ? { tipAmount: tipValue } : {}),
                    note: method === "TRANSFERENCIA" ? transferNote.trim() || undefined : undefined,
                  },
                ]
              : []),
        ];
        const discountCodeId = discountMode === "CODIGO" ? resolvedCode?.id : undefined;
        const redeemPoints = discountMode === "PUNTOS" ? true : undefined;
        const manualDiscount =
          discountMode === "MANUAL"
            ? {
                type: manualType,
                value: Number(manualValue) || 0,
                reason: manualReason,
                authorizingPin,
              }
            : undefined;

        let saleId: string;
        if (activeTabId) {
          // Cerrar una cuenta abierta (ver "cambios para la sección de
          // punto de venta") — si hay productos en el carrito, se agregan
          // como la última ronda en la misma transacción que cobra.
          saleId = activeTabId;
          await closeTab({
            saleId: activeTabId,
            branchId,
            shiftId,
            employeeId,
            items: lines.length > 0 ? lines.map(cartLineToSaleItemInput) : undefined,
            payments,
            tipAmount: tipValue,
            customerId: selectedCustomer?.id,
            discountCodeId,
            manualDiscount,
            redeemPoints,
            allowShortage: allowShortageNow,
            clientRequestId,
          });
        } else {
          const created = await createSale({
            branchId,
            shiftId,
            employeeId,
            items: lines.map(cartLineToSaleItemInput),
            // El checkout hoy solo soporta un método por venta. El modelo
            // (SalePayment) ya permite pagos divididos — falta la UI.
            payments,
            tipAmount: tipValue,
            orderType,
            // Mesa o "¿A nombre de quién?" (Para llevar / A domicilio): se
            // guarda en todos los casos para el ticket, Caja y Ventas (H3).
            tableNumber: tableNumber.trim() || undefined,
            domicilioOrigen: orderType === "DOMICILIO" ? domicilioOrigen : undefined,
            customerId: selectedCustomer?.id,
            discountCodeId,
            manualDiscount,
            redeemPoints,
            allowShortage: allowShortageNow,
            clientRequestId,
            onlineOrderId: onlineOrder?.id,
          });
          saleId = created.id;
        }
        const receipt: SaleReceipt = {
          saleId,
          total: Math.round((totalToCollect + voucherApplied) * 100) / 100,
          payments,
          cashReceived: isSplit
            ? splitCashRows.length > 0
              ? splitCashRows.reduce((sum, row) => sum + (Number(row.received) || 0), 0)
              : null
            : method === "EFECTIVO" && totalToCollectCents > 0
              ? cashReceivedCents / 100
              : null,
          change: isSplit
            ? splitCashRows.length > 0
              ? splitChangeCents / 100
              : null
            : method === "EFECTIVO" && totalToCollectCents > 0
              ? (cashReceivedCents - totalToCollectCents) / 100
              : null,
          taxIncluded,
          pointsUsed: discountMode === "PUNTOS" ? pointsUsablePoints : 0,
          split: isSplit,
          whatsAppHref: saleWhatsAppHref({
            phone: selectedCustomer?.phone,
            businessName: settings.businessName,
            folio: saleFolio(saleId),
            items: [
              ...(activeTabId ? (activeTabSummary?.items ?? []) : []).map((item) => ({
                name: receiptItemName(item.productName, item.productVariantName),
                quantity: item.quantity,
              })),
              ...lines.map((line) => ({ name: receiptItemName(line.productName, line.variantName), quantity: line.quantity })),
            ],
            total: totalToCollect + voucherApplied,
          }),
        };
        requestIdRef.current = null;
        clear();
        setAllowShortage(false);
        setDiscountMode("NINGUNO");
        resetDiscountState();
        setTransferNote("");
        setVoucher(null);
        setVoucherOpen(false);
        setTipMode("NINGUNA");
        setTipCustom("");
        setConfirmHighTip(false);
        setCashReceived("");
        setCashPreset(false);
        setSplitRows(null);
        onConfirmed(receipt);
        setOfflineRetry(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la venta.");
        // Solo una falla de red reintenta sola — un error de negocio real
        // (stock, PIN, etc.) se queda mostrado para que el cajero lo
        // resuelva a mano.
        setOfflineRetry(err instanceof NetworkError);
      }
    });
  }

  // Reintenta el mismo cobro (mismo clientRequestId, nunca duplica) cada
  // vez que el navegador avisa que volvió la red, y además cada 5s por si
  // el aviso del navegador no llega (ej. el servidor se reinició pero el
  // WiFi nunca se desconectó).
  useEffect(() => {
    if (!offlineRetry) return;
    const retry = () => handleConfirm();
    const interval = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineRetry]);

  // Misma condición que deshabilita el botón — se reutiliza para Enter
  // (ver handleKeyDown) en vez de duplicarla y arriesgar que se desfasen.
  const confirmDisabled =
    isPending ||
    isPreviewLoading ||
    (shortages.length > 0 && !allowShortage && !canOverrideShortage) ||
    (isHighTip && !confirmHighTip) ||
    (hasCafe && tipMode === "MONTO" && Number(tipCustom) < 0) ||
    verifiedSubtotal === null ||
    (lines.length === 0 && !activeTabId) ||
    (discountMode === "CODIGO" && (!resolvedCode || isCodeAmountLoading || codeAmount === null)) ||
    (discountMode === "PUNTOS" && isPointsLoading) ||
    (discountMode === "MANUAL" && (!authorizingPin || manualDiscountError !== null)) ||
    cashReceivedNegative ||
    (isSplit
      ? splitHasNegative ||
        splitRows!.length === 0 ||
        splitRows!.some((r) => !(Number(r.amount) > 0)) ||
        splitRemainingCents !== 0 ||
        splitHasInsufficientCash
      : method === "EFECTIVO" && totalToCollectCents > 0 && (cashReceived === "" || cashReceivedCents < totalToCollectCents));

  // Enter confirma el cobro en cuanto el formulario ya es válido — salvo
  // dentro de un <textarea> (ahí Enter es un salto de línea) o mientras se
  // escribe el código de descuento (ahí Enter valida el código, ver su
  // propio onKeyDown más abajo).
  // Texto del botón final: dice cuánto y cómo se cobra, para que sea la
  // última verificación del monto antes de confirmar (auditoría UX-02).
  const METHOD_PHRASE: Partial<Record<PaymentMethod, string>> = {
    EFECTIVO: "en efectivo",
    TARJETA: "con tarjeta",
    TRANSFERENCIA: "por transferencia",
  };
  const methodPhrase = METHOD_PHRASE[method] ?? `con ${PAYMENT_METHOD_LABELS[method].toLowerCase()}`;
  // Sin efectivo capturado también "faltan": el botón explica por qué
  // está deshabilitado en vez de invitar a cobrar.
  const missingCashCents =
    !isSplit && method === "EFECTIVO" && !cashReceivedNegative && totalToCollectCents > 0
      ? totalToCollectCents - (cashReceived === "" ? 0 : cashReceivedCents)
      : 0;
  // Faltantes de insumo: el botón mismo pide la confirmación (zona F/G).
  const hasUnconfirmedShortage = shortages.length > 0 && !allowShortage;
  const needsShortageConfirm = hasUnconfirmedShortage && canOverrideShortage;
  const confirmLabel = isPending
    ? "Cobrando…"
    : previewError && !isPreviewLoading
      ? "No se puede cobrar"
      : isPreviewLoading || verifiedSubtotal === null
      ? "Calculando…"
      : missingCashCents > 0
        ? `Faltan ${formatCurrency(missingCashCents / 100)}`
        : hasUnconfirmedShortage && !canOverrideShortage
          ? "No se puede cobrar"
          : needsShortageConfirm
            ? `Cobrar ${formatCurrency(totalToCollect)} de todos modos`
            : voucherApplied > 0 && totalToCollect === 0
              ? `Cobrar ${formatCurrency(voucherApplied)} con el vale`
              : isSplit
                ? `Cobrar ${formatCurrency(totalToCollect)} en ${splitRows!.length} ${splitRows!.length === 1 ? "pago" : "pagos"}${voucherApplied > 0 ? " + vale" : ""}`
                : `Cobrar ${formatCurrency(totalToCollect)} ${methodPhrase}${voucherApplied > 0 ? " + vale" : ""}`;

  // Zona A: de qué cuenta se trata.
  const ORDER_CONTEXT: Record<string, string> = { CONSUMO_LOCAL: "Mesa", PARA_LLEVAR: "Para llevar", DOMICILIO: "A domicilio" };
  const checkoutContext =
    orderType === "CONSUMO_LOCAL"
      ? `Mesa ${tableNumber || "—"}`
      : `${ORDER_CONTEXT[orderType] ?? ""}${tableNumber ? ` · ${tableNumber}` : ""}${selectedCustomer ? ` · ${selectedCustomer.name}` : ""}`;

  // Zona E: abierta si el cajero la abrió o si hay un descuento a medio
  // capturar (si se plegara, el botón de cobro quedaría deshabilitado sin
  // que se vea por qué).
  const adjustForcedOpen =
    (discountMode === "CODIGO" && (!resolvedCode || codeError !== null)) ||
    (discountMode === "MANUAL" && (!authorizingPin || manualDiscountError !== null));
  const adjustVisible = adjustOpen || adjustForcedOpen;
  const adjustSummary =
    discountPreview > 0 && discountMode !== "PUNTOS"
      ? `−${formatCurrency(discountPreview)}${discountMode === "CODIGO" && resolvedCode ? ` · ${resolvedCode.label}` : ""}`
      : "";

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // Ya lo atendió el teclado físico (keysRef).
    if (e.key !== "Enter" || e.nativeEvent.defaultPrevented) return;
    const target = e.target as HTMLElement;
    // En un botón/enlace/selector, Enter debe activar ESE elemento (ej.
    // "+$100"), no cobrar; tampoco en un <textarea> (salto de línea).
    if (["TEXTAREA", "BUTTON", "A", "SELECT"].includes(target.tagName)) return;
    if (confirmDisabled) return;
    e.preventDefault();
    handleConfirm(needsShortageConfirm);
  }

  // Teclado físico sin campo enfocado: las cifras van a "Recibido" y Enter
  // cobra. Un código de barras (6 o más teclas seguidas, ver
  // use-barcode-scanner.ts) no es dinero: se deja lo que había antes.
  const cashActive = open && !isSplit && method === "EFECTIVO" && !isPending;
  const keysRef = useRef<{ onKey: (e: KeyboardEvent) => void }>({ onKey: () => {} });
  const burstRef = useRef({ count: 0, last: 0, before: "", preset: false });
  keysRef.current.onKey = (e) => {
    if (!open || e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const burst = burstRef.current;
    if (e.key === "Enter") {
      const scanned = burst.count >= 6 && performance.now() - burst.last <= 60;
      burst.count = 0;
      if (scanned) {
        e.preventDefault();
        if (cashActive) {
          setCashReceived(burst.before);
          setCashPreset(burst.preset);
        }
        return;
      }
      const onControl = (e.target as HTMLElement | null)?.closest?.("button, a, select, summary");
      if (onControl || confirmDisabled) return;
      e.preventDefault();
      handleConfirm(needsShortageConfirm);
      return;
    }
    if (e.key.length === 1) {
      const now = performance.now();
      if (now - burst.last > 60) {
        burst.count = 0;
        burst.before = cashReceived;
        burst.preset = cashPreset;
      }
      burst.count += 1;
      burst.last = now;
    }
    if (cashActive && isCashKey(e.key)) {
      e.preventDefault();
      typeCash(e.key);
    }
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => keysRef.current.onKey(e);
    // En captura: el lector detiene su Enter antes de que llegue aquí.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  // Al abrir, el foco pasa al título: "Cobrar" ya no está en pantalla.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) titleRef.current?.focus({ preventScroll: true });
  }, [open]);

  const loadingTotal = isPreviewLoading || verifiedSubtotal === null;
  const cashShort = cashReceivedCents < totalToCollectCents;
  const cards =
    method === "EFECTIVO"
      ? {
          label: cashShort ? "Falta" : "Cambio",
          value: formatCurrency(Math.abs(cashReceivedCents - totalToCollectCents) / 100),
        }
      : {
          label: method === "TARJETA" ? "Cobra en la terminal" : "Debe llegar",
          value: formatCurrency(totalToCollect),
        };
  const cashChange = method === "EFECTIVO" && !cashShort && cashReceived !== "";
  const summaryParts = [
    ...appliedPromotions.map((promo) => `Promoción: ${promo.name} −${formatCurrency(promo.saving)}`),
    ...(tipValue > 0 ? [`Propina +${formatCurrency(tipValue)}`] : []),
  ];
  const breakdown = (id: string) => (
          <div id={id} className="flex flex-col gap-1 text-sm">
            {activeTabId && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Ya registrado{lines.length > 0 ? " + esta ronda" : ""}</span>
                <span className="tabular-nums">
                  {formatCurrency(activeTabBaseTotal ?? 0)}
                  {lines.length > 0 && ` + ${formatCurrency(subtotal())}`}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatCurrency(rawSubtotal)}</span>
            </div>
            {appliedPromotions.map((promo) => (
              <div key={promo.name} className="flex items-center justify-between font-medium">
                <span>Promoción: {promo.name}</span>
                <span className="tabular-nums">ya incluye −{formatCurrency(promo.saving)}</span>
              </div>
            ))}
            {discountPreview > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>{discountName}</span>
                <span className="tabular-nums">−{formatCurrency(discountPreview)}</span>
              </div>
            )}
            {tipValue > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Propina</span>
                <span className="tabular-nums">+{formatCurrency(tipValue)}</span>
              </div>
            )}
          </div>
  );
  const totalButton = (id: string, className: string) => (
    <button
      type="button"
      onClick={() => setShowBreakdown((v) => !v)}
      aria-expanded={showBreakdown}
      aria-controls={id}
      className={cn(
        "flex min-h-11 items-center gap-1 rounded-xl font-bold tabular-nums tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        className
      )}
    >
      <span className="sr-only">Total a cobrar: </span>
      {loadingTotal ? (
        <span className="inline-block h-9 w-28 animate-pulse rounded-md bg-muted" aria-label="Calculando total" />
      ) : (
        formatCurrency(totalToCollect)
      )}
      <ChevronDown
        className={cn("h-5 w-5 text-muted-foreground transition-transform", showBreakdown && "rotate-180")}
        aria-hidden="true"
      />
      <span className="sr-only">{showBreakdown ? "Ocultar desglose" : "Ver desglose"}</span>
    </button>
  );
  const methodOptions: { value: PaymentMethod | "DIVIDIR"; label: string }[] = [
    ...paymentMethods,
    ...(paymentMethods.length > 1 ? [{ value: "DIVIDIR" as const, label: "Dividir" }] : []),
  ];
  const keyClass =
    "flex min-h-14 items-center justify-center rounded-2xl text-2xl font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40";

  return (
    <div className={open ? "contents" : "hidden"} onKeyDown={handleKeyDown}>
      {/* Encima del catálogo en tablet (la rejilla de pos-workspace.tsx es
          quien lo posiciona); en celular, el resto de la pantalla. */}
      <section
        aria-labelledby="checkout-title"
        data-testid="panel-cobro"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-background p-4 md:absolute md:inset-y-0 md:left-0 md:right-[360px] md:z-10 lg:right-[400px] lg:px-6 xl:right-[440px]"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            data-shortcut="cerrar"
            aria-label="Atrás"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="checkout-title" ref={titleRef} tabIndex={-1} className="text-2xl font-semibold leading-7 outline-none">
              <span className="md:hidden">Cobrar</span>
              <span className="hidden md:inline">¿Cómo paga?</span>
            </h2>
            <p className="truncate text-sm text-muted-foreground">{checkoutContext}</p>
          </div>
          {totalButton("checkout-breakdown-celular", "text-3xl md:hidden")}
        </div>
        {showBreakdown && <div className="md:hidden">{breakdown("checkout-breakdown-celular")}</div>}

        {!orderCoupon && selectedCustomer && (walletUnits.length > 0 || customerCoupons.length > 0) && (
          <CustomerRewardsStrip
            customer={selectedCustomer}
            active={open}
            verified={customerVerified}
            onVerified={() => setCustomerVerified(true)}
            walletUnits={walletUnits}
            quotes={pointsQuotes}
            coupons={customerCoupons}
            applied={rewardApplied}
            onTogglePoints={() => {
              resetDiscountState();
              setDiscountMode(discountMode === "PUNTOS" ? "NINGUNO" : "PUNTOS");
            }}
            onToggleCoupon={(id) => {
              const coupon = customerCoupons.find((c) => c.id === id);
              resetDiscountState();
              if (!coupon || rewardApplied === id) setDiscountMode("NINGUNO");
              else applyCustomerCoupon(coupon);
            }}
          />
        )}

        <div
          role="group"
          aria-label="Método de pago"
          className="grid flex-shrink-0 grid-cols-2 gap-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
        >
          {methodOptions.map((option) => {
            const selected = option.value === "DIVIDIR" ? isSplit : !isSplit && method === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                disabled={isPending}
                onClick={() => pickMethod(option.value)}
                className={cn(
                  "min-h-14 min-w-0 rounded-2xl border px-2 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:min-h-16",
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {/* La propina es solo de cafetería: sin cafetería no se muestra. En
            pago dividido cada quien deja la suya en su renglón. */}
        {hasCafe && !isSplit && (
          <div className="flex-shrink-0">
            <div role="group" aria-label="Propina" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-base font-semibold">Propina</span>
              <SegmentedButton
                selected={tipMode === "NINGUNA"}
                size="lg"
                aria-label="Sin propina"
                className="min-w-12 rounded-xl px-1 text-base"
                onClick={() => {
                  setTipMode("NINGUNA");
                  setTipCustom("");
                }}
              >
                Sin
              </SegmentedButton>
              {settings.tipPercents.map((pct) => (
                <SegmentedButton
                  key={pct}
                  selected={tipMode === "PORCENTAJE" && tipPercent === pct}
                  size="lg"
                  className="min-w-12 rounded-xl px-1 text-base"
                  onClick={() => {
                    setTipMode("PORCENTAJE");
                    setTipPercent(pct);
                    setTipCustom("");
                    setConfirmHighTip(false);
                  }}
                >
                  {pct}%
                </SegmentedButton>
              ))}
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="Otra $"
                aria-label="Otra propina en pesos"
                className="h-12 w-[4.75rem] rounded-xl bg-card px-2 text-center text-base"
                value={tipCustom}
                onChange={(e) => {
                  setTipCustom(e.target.value);
                  setTipMode(e.target.value.trim() === "" ? "NINGUNA" : "MONTO");
                  setConfirmHighTip(false);
                }}
              />
            </div>
            {tipMode === "MONTO" && Number(tipCustom) < 0 && <FieldError>La propina no puede ser negativa.</FieldError>}
          </div>
        )}
        {isHighTip && (
          <label className="flex min-h-11 flex-shrink-0 items-center gap-2 text-base text-destructive">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={confirmHighTip}
              onChange={(e) => setConfirmHighTip(e.target.checked)}
            />
            {isSplit
              ? `Confirmo propinas de más del ${settings.highTipThresholdPercent}% de la cafetería de alguien`
              : `Confirmo una propina de ${formatCurrency(tipValue)} (más del ${settings.highTipThresholdPercent}% de lo de cafetería)`}
          </label>
        )}

        {isSplit ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-base text-muted-foreground">Partes iguales entre</span>
              <Input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                className="h-11 w-16"
                aria-label="Número de personas"
                value={equalParts}
                onChange={(e) => setEqualParts(e.target.value)}
              />
              <Button type="button" variant="outline" className="h-11" onClick={splitEqually}>
                Repartir
              </Button>
            </div>
            {splitRows!.map((row, index) => {
              const changeCents = splitRowChangeCents(row);
              const tipCents = splitRowTipCents(row);
              return (
                <div key={row.id} className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card p-3">
                  <div className="flex items-center gap-2">
                    <Select
                      aria-label="Método de este pago"
                      className="min-w-0 flex-1"
                      value={row.method}
                      onChange={(e) => updateSplitRow(row.id, { method: e.target.value as PaymentMethod })}
                    >
                      {paymentMethods.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      className="w-24 flex-shrink-0"
                      aria-label={`Monto de este pago (${PAYMENT_METHOD_LABELS[row.method]})`}
                      placeholder="Su parte"
                      value={row.amount}
                      onChange={(e) => updateSplitRow(row.id, { amount: e.target.value })}
                      aria-invalid={isNegativeAmount(row.amount) || undefined}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11 flex-shrink-0"
                      aria-label={`Quitar pago ${index + 1}`}
                      title="Quitar este pago"
                      disabled={splitRows!.length === 1}
                      onClick={() => removeSplitRow(row.id)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  {hasCafe && (
                  <div className="flex gap-1" role="group" aria-label={`Propina del pago ${index + 1}`}>
                    {(
                      [
                        { key: "NINGUNA", label: "Sin", active: row.tipMode === "NINGUNA", patch: { tipMode: "NINGUNA" } },
                        ...settings.tipPercents.map((pct) => ({
                          key: `p${pct}`,
                          label: `${pct}%`,
                          active: row.tipMode === "PORCENTAJE" && row.tipPercent === pct,
                          patch: { tipMode: "PORCENTAJE", tipPercent: pct },
                        })),
                        { key: "MONTO", label: "Monto", active: row.tipMode === "MONTO", patch: { tipMode: "MONTO" } },
                      ] as { key: string; label: string; active: boolean; patch: Partial<SplitRow> }[]
                    ).map((opt) => (
                      <SegmentedButton
                        key={opt.key}
                        selected={opt.active}
                        aria-label={opt.key === "NINGUNA" ? "Sin propina" : undefined}
                        className="px-1"
                        onClick={() => {
                          updateSplitRow(row.id, opt.patch);
                          setConfirmHighTip(false);
                        }}
                      >
                        {opt.label}
                      </SegmentedButton>
                    ))}
                  </div>
                  )}
                  {hasCafe && row.tipMode === "MONTO" && (
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`Monto de propina del pago ${index + 1}`}
                      placeholder="Monto de la propina"
                      value={row.tipCustom}
                      onChange={(e) => {
                        updateSplitRow(row.id, { tipCustom: e.target.value });
                        setConfirmHighTip(false);
                      }}
                    />
                  )}
                  <p className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      {tipCents > 0 ? `Parte + propina ${formatCurrency(tipCents / 100)}` : "Paga"}
                    </span>
                    <span className="font-semibold">{formatCurrency(splitRowTotalCents(row) / 100)}</span>
                  </p>
                  {(isNegativeAmount(row.amount) || isNegativeAmount(row.received)) && (
                    <FieldError className="mt-0">Los montos no pueden ser negativos.</FieldError>
                  )}
                  {row.method === "EFECTIVO" && (
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        className="flex-1"
                        aria-label="Efectivo recibido en este pago"
                        placeholder="Recibido"
                        value={row.received}
                        onChange={(e) => updateSplitRow(row.id, { received: e.target.value })}
                        aria-invalid={isNegativeAmount(row.received) || undefined}
                      />
                      <span
                        className={cn(
                          "w-32 text-right text-sm",
                          changeCents !== null && changeCents < 0 ? "text-destructive" : "font-semibold"
                        )}
                      >
                        {changeCents === null
                          ? "Cambio: —"
                          : changeCents < 0
                            ? "No alcanza"
                            : `Cambio: ${formatCurrency(changeCents / 100)}`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
            <Button type="button" variant="outline" className="h-11" onClick={addSplitRow}>
              + Agregar persona o método
            </Button>
            <div
              className={cn(
                "flex items-center justify-between text-sm font-medium",
                splitRemainingCents === 0 ? "text-success" : "text-destructive"
              )}
            >
              <span>
                {splitRemainingCents === 0
                  ? "Suma exacta"
                  : splitRemainingCents > 0
                    ? "Falta por asignar"
                    : "Sobra asignado"}
              </span>
              <span>{formatCurrency(Math.abs(splitRemainingCents) / 100)}</span>
            </div>
            {splitCashRows.length > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Cambio total a entregar</span>
                <span className="text-lg font-semibold">{formatCurrency(splitChangeCents / 100)}</span>
              </div>
            )}
          </div>
        ) : (
          // Las mismas casillas en los tres métodos: cambiar de uno a otro no
          // mueve nada. Celular y tablet vertical: dos tarjetas, atajos y
          // teclado; tablet horizontal: el teclado a la derecha.
          <div
            className="grid flex-shrink-0 grid-cols-2 gap-2.5 lg:min-h-[22rem] lg:flex-1 lg:grid-rows-[auto_auto_minmax(0,1fr)] lg:gap-4"
            data-testid="panel-metodo"
          >
            <div className="flex h-24 min-w-0 flex-col justify-center rounded-2xl border-2 border-primary bg-card px-4 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 lg:h-28">
              {method === "EFECTIVO" ? (
                <>
                  <Label htmlFor="cash-received" className="text-base font-normal text-muted-foreground">
                    Recibido
                  </Label>
                  <div className="flex items-baseline text-3xl font-semibold tabular-nums lg:text-4xl">
                    <span aria-hidden="true">$</span>
                    {/* inputMode="none": en la tablet basta el teclado de la
                        pantalla; el físico sigue escribiendo aquí. */}
                    <input
                      id="cash-received"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="none"
                      autoComplete="off"
                      placeholder="0"
                      value={cashReceived}
                      onChange={(e) => {
                        setCashReceived(e.target.value);
                        setCashPreset(false);
                      }}
                      aria-invalid={cashReceivedNegative || undefined}
                      aria-describedby={cashReceivedNegative ? "cash-received-error" : undefined}
                      className="w-full min-w-0 bg-transparent outline-none [appearance:textfield] placeholder:text-muted-foreground [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <span className="text-base text-muted-foreground">Total</span>
                  <span className="truncate text-3xl font-semibold tabular-nums lg:text-4xl">{formatCurrency(totalToCollect)}</span>
                </>
              )}
            </div>
            <div className="order-3 col-span-2 flex h-14 items-center gap-2 lg:col-span-1">
              {method === "EFECTIVO" ? (
                <>
                  <button
                    type="button"
                    // Mientras se calcula el total "Exacto" capturaría $0.
                    disabled={loadingTotal}
                    onClick={() => presetCash(totalToCollect)}
                    className={quickCashClass}
                  >
                    Exacto
                  </button>
                  {/* El siguiente billete redondo arriba del total
                      (lib/cash-count.ts). Reemplaza lo recibido, no suma. */}
                  {payWithSuggestions.length > 0 && (
                    <div className="flex min-w-0 flex-[2] gap-2" data-testid="paga-con" role="group" aria-label="Paga con">
                      {payWithSuggestions.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          disabled={loadingTotal}
                          onClick={() => presetCash(amount)}
                          aria-label={`Paga con $${amount}`}
                          aria-pressed={cashReceived !== "" && cashReceivedCents === amount * 100}
                          className={quickCashClass}
                        >
                          ${amount}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : method === "TRANSFERENCIA" ? (
                <Input
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Nota (banco, referencia, etc.)"
                  aria-label="Nota de la transferencia"
                  className="h-14 rounded-2xl bg-card px-4 text-base"
                />
              ) : (
                <p className="text-base text-muted-foreground">Confirma cuando pase.</p>
              )}
            </div>
            <div
              role="status"
              className={cn(
                "order-2 flex h-24 min-w-0 flex-col justify-center rounded-2xl px-4 lg:order-4 lg:h-auto lg:min-h-28",
                cashChange ? "bg-warning-muted" : "bg-muted"
              )}
            >
              <span className="text-base font-medium lg:text-lg">{cards.label}</span>
              <span
                data-testid="cambio"
                className="truncate text-3xl font-bold tabular-nums tracking-tight lg:text-5xl xl:text-6xl"
              >
                {loadingTotal ? "—" : cards.value}
              </span>
              {method === "TRANSFERENCIA" && (
                <span className="hidden text-base text-muted-foreground lg:block">Confirma cuando veas el depósito.</span>
              )}
            </div>
            <div
              role="group"
              aria-label="Teclado numérico"
              className="order-5 col-span-2 grid grid-cols-3 gap-2 lg:col-span-1 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:gap-2.5"
            >
              {CASH_KEYS.slice(0, 9).map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={!cashActive}
                  onClick={() => typeCash(key)}
                  className={cn(keyClass, "border border-border bg-card hover:bg-muted")}
                >
                  {key}
                </button>
              ))}
              <button
                type="button"
                disabled={!cashActive}
                onClick={() => {
                  setCashReceived("");
                  setCashPreset(false);
                }}
                className={cn(keyClass, "bg-secondary text-lg text-secondary-foreground hover:bg-secondary/80")}
              >
                Borrar
              </button>
              <button
                type="button"
                disabled={!cashActive}
                onClick={() => typeCash("0")}
                className={cn(keyClass, "border border-border bg-card hover:bg-muted")}
              >
                0
              </button>
              <button
                type="button"
                disabled={!cashActive}
                onClick={() => typeCash("Backspace")}
                aria-label="Quitar la última cifra"
                className={cn(keyClass, "bg-secondary text-secondary-foreground hover:bg-secondary/80")}
              >
                <Delete className="h-7 w-7" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
        {!isSplit && method === "EFECTIVO" && cashReceivedNegative && (
          <FieldError id="cash-received-error" className="mt-0">
            El monto recibido no puede ser negativo.
          </FieldError>
        )}

        {/* Cupón o descuento va plegado y se queda abierto mientras haya uno a
            medio capturar. Un pedido en línea con cupón ya trae el suyo y no
            admite otro. */}
        <div className="grid flex-shrink-0 items-start gap-2.5 lg:grid-cols-2">
      {orderCoupon && (
        <p className="rounded-2xl border border-border bg-card p-3 text-base lg:col-span-2" data-testid="cupon-del-pedido">
          <span className="font-medium">Cupón del pedido: {orderCoupon.label}</span>{" "}
          <span className="tabular-nums">−{formatCurrency(orderCoupon.amount)}</span>. Ya está aplicado; no admite otro descuento.
        </p>
      )}
      <div className={cn("rounded-2xl border border-border bg-card", orderCoupon && "hidden", adjustVisible && "lg:col-span-2")}>
        <button
          type="button"
          onClick={() => setAdjustOpen((v) => !v)}
          aria-expanded={adjustVisible}
          aria-controls="checkout-adjust"
          disabled={adjustForcedOpen}
          className="flex min-h-[3.25rem] w-full items-center justify-between gap-2 rounded-2xl px-4 text-left text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:hover:bg-transparent"
        >
          <span>Cupón o descuento</span>
          <span className="flex items-center gap-2 font-normal text-muted-foreground">
            {adjustSummary}
            <ChevronDown className={cn("h-4 w-4 transition-transform", adjustVisible && "rotate-180")} aria-hidden="true" />
          </span>
        </button>
        {adjustVisible && (
          <div id="checkout-adjust" className="flex flex-col gap-4 border-t border-border p-3">
      <div>
        <p className="mb-2 text-sm font-medium">Descuento</p>
        <SegmentedControl
          label="Descuento"
          options={discountModes}
          value={discountMode}
          onChange={(mode) => {
            setDiscountMode(mode);
            resetDiscountState();
          }}
          className="flex-nowrap"
        />
      </div>

      {discountMode === "CODIGO" && (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <div className="flex items-end gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="code">Código</Label>
              <Input
                id="code"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  setResolvedCode(null);
                }}
                onKeyDown={(e) => {
                  // Enter aquí valida el código, no intenta cobrar — por
                  // eso se detiene antes de llegar al onKeyDown del panel.
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isCheckingCode && codeInput) handleCheckCode();
                  }
                }}
                placeholder="ej. VERANO10"
              />
            </div>
            <Button type="button" variant="outline" onClick={handleCheckCode} disabled={isCheckingCode || !codeInput}>
              {isCheckingCode ? "Validando…" : "Validar"}
            </Button>
          </div>
          {codeError && <Alert variant="error">{codeError}</Alert>}
          {resolvedCode && !codeError && (
            <p className="text-sm text-muted-foreground">
              Válido — {resolvedCode.label}
              {isCodeAmountLoading || codeAmount === null ? ", calculando…" : `, descuento de ${formatCurrency(discountPreview)}`}
            </p>
          )}
        </div>
      )}

      {discountMode === "MANUAL" && (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <div className="flex gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="manualType">Tipo</Label>
              <Select id="manualType" value={manualType} onChange={(e) => setManualType(e.target.value as DiscountType)}>
                {Object.entries(discountTypeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex w-28 flex-col gap-1">
              <Label htmlFor="manualValue">Valor</Label>
              <Input
                id="manualValue"
                type="number"
                min="0"
                step={manualType === "PORCENTAJE" ? "1" : "0.01"}
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="manualReason">Motivo</Label>
            <Select
              id="manualReason"
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value as ManualDiscountReason)}
            >
              {Object.entries(manualDiscountReasonLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="authorizingPin">PIN de quien autoriza</Label>
            <Input
              id="authorizingPin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="PIN de un empleado con permiso"
              value={authorizingPin}
              onChange={(e) => setAuthorizingPin(e.target.value)}
            />
          </div>
          {manualDiscountError && <Alert variant="error">{manualDiscountError}</Alert>}
        </div>
      )}

          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card px-4 py-1" data-testid="vale-checkout">
        {voucher ? (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>
              {voucher.code === onlineOrder?.prepaid?.voucherCode ? (
                <>
                  {onlineOrder.prepaid.online ? "Pago en línea del pedido" : "Abonos del apartado"} {onlineOrder.folio}:{" "}
                </>
              ) : (
                <>
                  Vale <span className="font-mono">{voucher.code}</span>{" "}
                </>
              )}
              paga{" "}
              <span className="font-semibold">{formatCurrency(voucherApplied)}</span>
              <span className="text-muted-foreground"> (saldo {formatCurrency(voucher.balance)})</span>
            </span>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setVoucher(null)}>
              Quitar
            </Button>
          </div>
        ) : voucherOpen ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="checkout-voucher">Código del vale</Label>
                <Input
                  id="checkout-voucher"
                  value={voucherInput}
                  autoComplete="off"
                  className="font-mono uppercase"
                  placeholder="VALE-XXXXXX"
                  onChange={(e) => setVoucherInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      void applyVoucher();
                    }
                  }}
                />
              </div>
              <Button type="button" variant="outline" className="h-11" disabled={voucherLoading || !voucherInput.trim()} onClick={() => void applyVoucher()}>
                Aplicar
              </Button>
            </div>
            {voucherError && <p className="text-sm text-destructive">{voucherError}</p>}
          </div>
        ) : (
          <button
            type="button"
            className="min-h-11 w-full text-left text-base font-medium hover:underline"
            onClick={() => setVoucherOpen(true)}
          >
            ¿Paga con un vale de saldo a favor?
          </button>
        )}
      </div>

        </div>
      </section>

      {/* Pie: en tablet, el de la columna de la cuenta. Errores, sin conexión
          y faltantes junto al botón que los resuelve. */}
      <div className="flex max-h-[60%] flex-shrink-0 flex-col gap-2 overflow-y-auto border-t border-border bg-card px-4 pb-4 pt-3 md:border-l">
        {previewError && !isPreviewLoading && <Alert variant="error">{previewError}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
        {offlineRetry && (
          <Alert variant="warning">Sin conexión. La venta se envía sola al volver; no la cobres otra vez.</Alert>
        )}
        {shortages.length > 0 && !allowShortage && (
          <Alert variant="warning">
            <p className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold">Insumos insuficientes según el inventario: </span>
                {shortages.map((s) => (s.pieces ? describePieceShortage(s.pieces) : `${s.name}: faltan ${s.missing} ${s.unit}`)).join(" · ")}.{" "}
                {shortages.some((s) => s.pieces)
                  ? "Las piezas de Pet Shop no se pueden vender de más: quita las que sobran."
                  : canOverrideShortage
                  ? "Puedes cobrar; Inventario lo verá como faltante para ajustarlo después."
                  : settings.shortagePolicy === "BLOQUEAR"
                    ? "No se permite vender sin insumos suficientes. Quita esos productos o registra la entrada de inventario."
                    : "Solo un gerente o administrador puede confirmar esta venta."}
              </span>
            </p>
          </Alert>
        )}
        {showBreakdown && <div className="hidden md:block">{breakdown("checkout-breakdown")}</div>}
        {!showBreakdown && discountPreview > 0 && (
          <div className="text-base" data-testid="descuento-aplicado">
            <p className="flex justify-between gap-3">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatCurrency(rawSubtotal)}</span>
            </p>
            <p className="flex justify-between gap-3 font-semibold">
              <span className="min-w-0 truncate">{discountName}</span>
              <span className="tabular-nums">−{formatCurrency(discountPreview)}</span>
            </p>
          </div>
        )}
        {!showBreakdown && summaryParts.length > 0 && (
          <p className="text-right text-sm text-muted-foreground">{summaryParts.join(" · ")}</p>
        )}
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="hidden text-lg font-medium leading-6 md:block">Total</p>
            {taxIncluded > 0 && (
              <p className="text-sm text-muted-foreground">
                Incluye IVA ({settings.taxRatePercent}%) <span className="tabular-nums">{formatCurrency(taxIncluded)}</span>
              </p>
            )}
          </div>
          {totalButton("checkout-breakdown", "hidden text-4xl md:flex")}
        </div>
        <Button
          size="lg"
          className={cn(
            "min-h-16 w-full flex-shrink-0 whitespace-normal rounded-2xl px-3 text-lg font-semibold leading-6 tabular-nums",
            needsShortageConfirm ? "bg-warning text-warning-foreground hover:bg-warning/90" : posAccentClass
          )}
          onClick={() => handleConfirm(needsShortageConfirm)}
          disabled={confirmDisabled}
          data-shortcut="cobrar"
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

const quickCashClass =
  "min-h-14 min-w-0 flex-1 rounded-2xl border border-primary bg-card px-2 text-lg font-semibold tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary dark:aria-pressed:border-foreground dark:aria-pressed:ring-foreground";
