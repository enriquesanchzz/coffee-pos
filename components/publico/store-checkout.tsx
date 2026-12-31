"use client";

import { LoyaltyStrip, type LoyaltyStripData } from "./loyalty-strip";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, CircleCheck, CreditCard, Gift, HandCoins, MapPin, PawPrint, ShoppingBag, Store, Ticket, TicketPercent, Truck } from "lucide-react";
import { STORE_POINTS_CODE } from "@/lib/loyalty-redeem-shared";
import { formatDeliveryDate } from "@/lib/delivery-schedule-shared";
import { formatDate } from "@/lib/time";
import {
  collectErrors,
  errorSummary,
  focusFirstError,
  invalidProps,
  phoneProblem,
  requiredProblem,
  withoutError,
  type FieldErrors,
} from "@/lib/form-check";
import { cn, formatCurrency } from "@/lib/utils";
import { displayAddress, mapsUrl, onlyLeftLabel, paymentMethodsPhrase } from "@/lib/store-text";
import { piecesLabel, tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { ComplementRow } from "./complement-row";
import { trackStoreEvent } from "./store-analytics";
import { readPendingPayment, savePendingPayment } from "./pending-payment";
import type { StoreProduct } from "@/lib/online-store";
import { DeliveryOption } from "./delivery-option";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import { deliveryFeeFor } from "@/lib/delivery-zones-shared";
import { QuantityStepper } from "./quantity-stepper";
import { StoreCrumbs } from "./store-crumbs";
import { PdpAlert, PdpFieldError, PdpLabel, pdpInput, pdpPrimaryButton, pdpTextarea } from "./pdp-field";

type VariantInfo = {
  id: string;
  productId: string;
  productName: string;
  variantName: string;
  imageUrl: string | null;
  tint: number;
  price: number;
  // Oferta relámpago vigente: precio normal y % (lib/flash-offers.ts).
  listPrice?: number;
  flash?: { percent: number; remaining: number | null };
  available: number;
};

export type StoreCheckoutConfig = {
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  // Zonas activas (Administración → Envíos), de la más barata a la más cara.
  // dates: próximos días de reparto de la zona ("YYYY-MM-DD"); vacío = sin fecha.
  // freeFrom: envío gratis desde ese subtotal en la zona (null = sin).
  zones: { id: string; name: string; area: string | null; fee: number; freeFrom: number | null; dates?: string[] }[];
  // Hoy en la zona del negocio, para decir "hoy"/"mañana".
  today?: string;
  storeAddress: string | null;
  storeHours: string | null;
  // Formas de pago al recibir (configuración de la tienda, Regla 0).
  paymentMethods: string[];
  // Pagar en línea con Clip (lib/clip.ts isOnlinePaymentReady).
  onlinePayment: boolean;
};

// Carrito + datos del pedido. Precios y existencias se consultan al abrir
// (y el servidor los vuelve a validar al pedir, lib/online-store.ts).
export function StoreCheckout({
  config,
  customer = null,
  loyalty = null,
  coupons = [],
  points = null,
}: {
  config: StoreCheckoutConfig;
  // Franja de lealtad (sin sesión y con texto configurado).
  loyalty?: LoyaltyStripData | null;
  // Con sesión de la cuenta: su nombre y teléfono ya vienen escritos.
  customer?: { name: string; phone: string | null } | null;
  // Con sesión: sus cupones vigentes (lib/online-store.ts listStoreCoupons).
  coupons?: StoreCoupon[];
  // Con sesión: su saldo de puntos de Pet Shop (lib/online-store.ts storePointsBalance).
  points?: StorePoints | null;
}) {
  const router = useRouter();
  const lines = useStoreCart((s) => s.lines);
  const setQuantity = useStoreCart((s) => s.setQuantity);
  const remove = useStoreCart((s) => s.remove);
  const clear = useStoreCart((s) => s.clear);
  const [hydrated, setHydrated] = useState(false);
  const [info, setInfo] = useState<Map<string, VariantInfo> | null>(null);
  const [loadError, setLoadError] = useState(false);
  // Productos que ya no se venden en línea: se quitan del carrito y se avisa.
  const [removedCount, setRemovedCount] = useState(0);
  // "Agrega a tu pedido": se piden con el primer carrito y se quitan las que ya lleva.
  const [complements, setComplements] = useState<StoreProduct[]>([]);

  const [fulfillment, setFulfillment] = useState<"RECOGER" | "ENVIO">(config.pickupEnabled ? "RECOGER" : "ENVIO");
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [address, setAddress] = useState("");
  // Con una sola zona se elige sola.
  const [zoneId, setZoneId] = useState(config.zones.length === 1 ? config.zones[0].id : "");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [payment, setPayment] = useState<"AL_RECIBIR" | "EN_LINEA">("AL_RECIBIR");
  const payOnline = config.onlinePayment && payment === "EN_LINEA";
  // Pedido que dejó en la página de pago de Clip.
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  // Carrito y datos → confirmar datos → "preparando tu pedido".
  const [step, setStep] = useState<"datos" | "confirmar">("datos");
  // Pedido aceptado: la animación se queda hasta abrir la página del pedido.
  const [placed, setPlaced] = useState(false);
  // Un solo cupón o código por pedido. El servidor dice cuánto descuenta
  // (/api/tienda/cupon) y se vuelve a preguntar si cambia el carrito.
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  // Sube cuando el servidor avisa que algo cambió: recarga precios y cupón.
  const [refresh, setRefresh] = useState(0);
  const errorRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);

  // Si regresa de la página de Clip con "atrás", el navegador puede devolver
  // esta página como se quedó: se quita la animación y se avisa del pedido.
  useEffect(() => {
    setPendingToken(readPendingPayment());
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setPlaced(false);
      setSending(false);
      setPendingToken(readPendingPayment());
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Al cambiar de paso: arriba de la página y el foco en el título.
  useEffect(() => {
    window.scrollTo(0, 0);
    if (step === "confirmar") stepHeadingRef.current?.focus();
  }, [step]);

  // El carrito se rehidrata en StoreNav; aquí se espera a que termine. Con
  // ?recuperar=<token> (recordatorio de carrito sin terminar,
  // lib/saved-carts.ts) se agregan antes las piezas guardadas.
  useEffect(() => {
    let cancelled = false;
    const done = async () => {
      const token = new URLSearchParams(window.location.search).get("recuperar");
      if (token) {
        try {
          const res = await fetch(`/api/tienda/carrito?recuperar=${encodeURIComponent(token)}`);
          const data = (await res.json()) as { lines?: { variantId: string; quantity: number }[] };
          const { lines: current, add } = useStoreCart.getState();
          for (const l of data.lines ?? []) {
            if (!current.some((c) => c.variantId === l.variantId)) add(l.variantId, l.quantity);
          }
        } catch {
          // Sin conexión: se queda el carrito que ya tenía.
        }
        window.history.replaceState(null, "", window.location.pathname);
      }
      if (!cancelled) setHydrated(true);
    };
    if (useStoreCart.persist.hasHydrated()) void done();
    const unsubscribe = useStoreCart.persist.onFinishHydration(() => void done());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const idsKey = lines.map((l) => l.variantId).sort().join(",");
  useEffect(() => {
    if (!hydrated) return;
    if (!idsKey) {
      setInfo(new Map());
      return;
    }
    let cancelled = false;
    fetch(`/api/tienda/carrito?ids=${encodeURIComponent(idsKey)}&sugerencias=1`)
      .then((r) => r.json())
      .then((data: { variants: VariantInfo[]; complements?: StoreProduct[] }) => {
        if (cancelled) return;
        setComplements(data.complements ?? []);
        const map = new Map(data.variants.map((v) => [v.id, v]));
        const gone = idsKey.split(",").filter((id) => !map.has(id));
        if (gone.length) {
          setRemovedCount((n) => n + gone.length);
          gone.forEach((id) => useStoreCart.getState().remove(id));
        }
        setInfo(map);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [hydrated, idsKey, refresh]);

  // Descuento del cupón elegido para lo que hay ahora en el carrito. Si ya no
  // se puede usar, se quita y se dice por qué.
  const cartKey = lines
    .map((l) => `${l.variantId}:${l.quantity}:${info?.get(l.variantId)?.price ?? ""}`)
    .sort()
    .join(",");
  useEffect(() => {
    setCoupon(null);
    if (!couponCode || !hydrated || !cartKey) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await quoteCoupon(
        couponCode,
        useStoreCart.getState().lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }))
      );
      if (cancelled) return;
      if ("error" in result) {
        setCouponCode(null);
        setCouponError(result.error);
      } else {
        setCoupon(result);
        setCouponError(null);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [couponCode, cartKey, hydrated, refresh]);

  if (sending || placed) return <PreparingOrder payOnline={payOnline} />;
  if (!hydrated || (info === null && !loadError)) {
    return <p className="py-10 text-center text-sm text-pdp-text-2">Cargando tu carrito…</p>;
  }
  if (loadError) {
    return <PdpAlert>No pudimos cargar tu carrito. Revisa tu conexión y recarga la página.</PdpAlert>;
  }

  const items = lines
    .map((l) => ({ line: l, variant: info!.get(l.variantId) }))
    .filter((i): i is { line: typeof i.line; variant: VariantInfo } => !!i.variant);
  const subtotal = items.reduce((sum, i) => sum + i.variant.price * i.line.quantity, 0);
  const zone = config.zones.find((z) => z.id === zoneId) ?? null;
  const zoneDates = fulfillment === "ENVIO" ? (zone?.dates ?? []) : [];
  const chosenDate = zoneDates.includes(deliveryDate) ? deliveryDate : "";
  // null: con envío y sin zona elegida todavía.
  const shipping =
    fulfillment === "ENVIO" ? (zone ? deliveryFeeFor(subtotal, zone.fee, zone.freeFrom) : null) : 0;
  const discount = coupon?.discount ?? 0;
  // Elegido pero aún sin calcular: no se avanza con un total a medias.
  const couponPending = couponCode !== null && coupon === null;
  const total = Math.round((subtotal - discount + (shipping ?? 0)) * 100) / 100;
  const overStock = items.some((i) => i.line.quantity > i.variant.available);

  if (lines.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-14 text-center">
        <span className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-pdp-tint-2">
          <ShoppingBag className="h-9 w-9 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
        </span>
        <h1 className="text-xl font-semibold">Tu carrito está vacío</h1>
        <Link href="/tienda" className={cn(pdpPrimaryButton, "h-14 rounded-full px-8")}>
          Ir a la tienda
        </Link>
      </div>
    );
  }
  const pieces = items.reduce((sum, i) => sum + i.line.quantity, 0);

  // Paso 1: valida los datos y pasa a confirmarlos.
  function handleReview(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (couponPending) return;
    // S2: todos los campos a la vez (mismas reglas que lib/online-store.ts).
    const errors = collectErrors({
      "order-name": requiredProblem(name, "Tu nombre es obligatorio."),
      "order-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Tu teléfono es obligatorio." }),
      "order-zone": fulfillment === "ENVIO" && !zone ? "Elige tu zona de entrega." : null,
      "order-date": zoneDates.length > 0 && !chosenDate ? "Elige qué día quieres recibir tu pedido." : null,
      "order-address": fulfillment === "ENVIO" ? requiredProblem(address, "La dirección de entrega es obligatoria.") : null,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, ["order-zone", "order-date", "order-name", "order-phone", "order-address"]);
      return;
    }
    // Respaldo del carrito, para recordárselo si no termina (no se espera).
    void fetch("/api/tienda/carrito", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, website, lines: items.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity })) }),
    }).catch(() => {});
    setStep("confirmar");
  }

  // Paso 2: envía el pedido. La animación dura al menos un momento para que
  // se alcance a leer, aunque el servidor conteste al instante.
  async function placeOrder() {
    setError(null);
    setSending(true);
    const minimum = new Promise((resolve) => setTimeout(resolve, 2200));
    try {
      const [res] = await Promise.all([
        fetch("/api/tienda/pedido", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: items.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity })),
            fulfillment,
            name,
            phone,
            address: fulfillment === "ENVIO" ? address : undefined,
            deliveryZoneId: fulfillment === "ENVIO" ? zone?.id : undefined,
            deliveryDate: chosenDate || undefined,
            notes,
            payment: payOnline ? "EN_LINEA" : "AL_RECIBIR",
            // Con cupón o puntos: el total que está viendo; si ya no es
            // ese, el servidor no toma el pedido.
            ...(coupon?.code === STORE_POINTS_CODE
              ? { usePoints: true, expectedTotal: total }
              : coupon
                ? { couponCode: coupon.code, expectedTotal: total }
                : {}),
            privacyAccepted,
            website,
          }),
        }),
        minimum,
      ]);
      const data = (await res.json().catch(() => null)) as {
        ok: boolean;
        publicToken?: string;
        paymentUrl?: string;
        error?: string;
        coupon?: boolean;
      } | null;
      if (data?.ok && data.publicToken && data.paymentUrl) {
        // El carrito se vacía hasta que el pago se confirma
        // (components/publico/payment-watcher.tsx).
        savePendingPayment(data.publicToken);
        setPlaced(true);
        window.location.assign(data.paymentUrl);
        return;
      }
      if (data?.ok && data.publicToken) {
        trackStoreEvent("PEDIDO", { orderToken: data.publicToken });
        setPlaced(true);
        clear();
        router.push(`/tienda/pedido/${data.publicToken}`);
        return;
      }
      setError(data?.error ?? "No se pudo enviar tu pedido. Intenta de nuevo.");
      // El cupón o el total cambiaron: se recalcula antes de reintentar.
      if (data?.coupon) setRefresh((n) => n + 1);
    } catch {
      setError("No hay conexión. Revisa tu internet e intenta de nuevo.");
    }
    setSending(false);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  // El resumen de campos se calcula de los errores que quedan: al corregir
  // la zona (o el campo) desaparece, en vez de seguir diciendo "Revisa el
  // campo marcado." hasta el siguiente intento.
  const fieldCount = Object.keys(fieldErrors).length;
  const shownError = error ?? (fieldCount > 0 ? errorSummary(fieldErrors) : null);
  const errorBox = shownError && (
    <div ref={errorRef} tabIndex={-1} className="outline-none">
      <PdpAlert>{shownError}</PdpAlert>
    </div>
  );

  if (step === "confirmar") {
    const deliveryText =
      fulfillment === "RECOGER"
        ? config.storeAddress
          ? `Recoges en tienda: ${displayAddress(config.storeAddress)}`
          : "Recoges en tienda"
        : `Envío a domicilio${zone && config.zones.length > 1 ? ` (${zone.name})` : ""}: ${address.trim()}${
            chosenDate ? `. Llega el ${formatDeliveryDate(chosenDate, config.today)}` : ""
          }`;
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-5 pt-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setStep("datos")}
            aria-label="Volver a editar tu pedido"
            className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
          <div>
            <h1 ref={stepHeadingRef} tabIndex={-1} className="text-[30px] font-semibold leading-tight tracking-[-0.5px] outline-none">
              Confirma tu pedido
            </h1>
            <p className="text-sm text-pdp-text-2">Revisa que todo esté bien antes de enviarlo.</p>
          </div>
        </div>

        <section aria-labelledby="confirmar-datos" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4">
          <h2 id="confirmar-datos" className="text-base font-semibold">
            Tus datos
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-pdp-text-2">Nombre</dt>
            <dd className="font-medium">{name.trim()}</dd>
            <dt className="text-pdp-text-2">WhatsApp</dt>
            <dd className="font-medium tabular-nums">{phone.trim()}</dd>
            <dt className="text-pdp-text-2">Entrega</dt>
            <dd className="font-medium">{deliveryText}</dd>
            {config.onlinePayment && (
              <>
                <dt className="text-pdp-text-2">Pago</dt>
                <dd className="font-medium">{payOnline ? "En línea, con tarjeta" : fulfillment === "RECOGER" ? "Al recoger" : "Al recibir"}</dd>
              </>
            )}
            {notes.trim() && (
              <>
                <dt className="text-pdp-text-2">Notas</dt>
                <dd className="font-medium">{notes.trim()}</dd>
              </>
            )}
          </dl>
        </section>

        <section aria-labelledby="confirmar-productos" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4">
          <h2 id="confirmar-productos" className="text-base font-semibold">
            Productos · {piecesLabel(pieces)}
          </h2>
          <ul className="flex flex-col gap-2 text-sm">
            {items.map(({ line, variant }) => (
              <li key={variant.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-semibold tabular-nums">{line.quantity} ×</span> {variant.productName}
                  {variant.variantName.trim().toLowerCase() !== "única" && (
                    <span className="text-pdp-text-2"> · {variant.variantName}</span>
                  )}
                </span>
                <span className="font-medium tabular-nums">{formatCurrency(variant.price * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <Totals
            subtotal={subtotal}
            discount={couponPending ? null : discount}
            discountLabel={coupon?.label ?? null}
            shipping={shipping}
            fulfillment={fulfillment}
            deliveryFee={zone?.fee ?? config.zones[0]?.fee ?? 0}
            freeDeliveryFrom={(zone ?? (config.zones.length === 1 ? config.zones[0] : null))?.freeFrom ?? null}
            paymentMethods={config.paymentMethods}
            payOnline={payOnline}
          />
        </section>

        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 flex-shrink-0"
            checked={privacyAccepted}
            onChange={(e) => setPrivacyAccepted(e.target.checked)}
          />
          <span>
            Leí y acepto el{" "}
            <Link href="/privacidad" target="_blank" className="underline underline-offset-2 hover:text-pdp-caramel-dark">
              aviso de privacidad
            </Link>{" "}
            y los{" "}
            <Link href="/terminos" target="_blank" className="underline underline-offset-2 hover:text-pdp-caramel-dark">
              términos y cambios
            </Link>
            .
          </span>
        </label>

        {couponError && <PdpAlert tone="warning">{couponError} Quitamos el descuento: revisa tu total.</PdpAlert>}
        {errorBox}
        <button
          type="button"
          onClick={placeOrder}
          className={cn(pdpPrimaryButton, "h-[60px] w-full rounded-[20px]")}
          disabled={!privacyAccepted || overStock || couponPending || items.length === 0}
        >
          {payOnline ? "Ir a pagar" : "Hacer pedido"}
        </button>
        <button type="button" onClick={() => setStep("datos")} className={secondaryButton}>
          Editar pedido
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-5 pt-5 md:grid-cols-[1fr_minmax(0,26rem)] md:gap-8">
      <div className="flex flex-col gap-5">
        <StoreCrumbs
          className="-my-3"
          items={[{ label: "Tienda", href: "/tienda" }, { label: "Carrito" }]}
        />
        <div className="flex items-center gap-3">
          <Link
            href="/tienda"
            aria-label="Volver a la tienda"
            className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </Link>
          <div>
            <h1 id="carrito-titulo" className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">
              Tu carrito
            </h1>
            <p className="text-sm text-pdp-text-2">{piecesLabel(pieces)}</p>
          </div>
        </div>
        {pendingToken && (
          <PdpAlert tone="warning">
            Tienes un pedido esperando tu pago.{" "}
            <Link href={`/tienda/pedido/${pendingToken}`} className="font-semibold underline underline-offset-2">
              Ver y pagar
            </Link>
          </PdpAlert>
        )}
        <LoyaltyStrip data={loyalty} />

        <section aria-labelledby="entrega-titulo" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4">
          <h2 id="entrega-titulo" className="text-base font-semibold">
            ¿Cómo lo quieres recibir?
          </h2>
          {config.pickupEnabled && config.deliveryEnabled ? (
            <div role="radiogroup" aria-labelledby="entrega-titulo" className="grid gap-2 sm:grid-cols-2">
              <DeliveryOption
                name="entrega"
                value="RECOGER"
                checked={fulfillment === "RECOGER"}
                onChange={() => setFulfillment("RECOGER")}
                title="Recoger en tienda"
                detail={config.storeAddress ? displayAddress(config.storeAddress) : "En la tienda"}
                Icon={Store}
              />
              <DeliveryOption
                name="entrega"
                value="ENVIO"
                checked={fulfillment === "ENVIO"}
                onChange={() => setFulfillment("ENVIO")}
                title="Envío a domicilio"
                detail="Te lo llevamos"
                Icon={Truck}
              />
            </div>
          ) : null}
          {fulfillment === "RECOGER" ? (
            <div className="flex flex-col gap-1 text-sm text-pdp-text-2">
              <p>
                Recoges en tienda
                {config.storeAddress ? (
                  <>
                    :{" "}
                    <a
                      href={mapsUrl(config.storeAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-pdp-ink underline underline-offset-2 hover:text-pdp-caramel-dark"
                    >
                      {displayAddress(config.storeAddress)}
                    </a>
                  </>
                ) : null}
                . Te avisamos por WhatsApp cuando esté listo.
              </p>
              {config.storeHours && <p>Horario: {config.storeHours}</p>}
            </div>
          ) : config.zones.length > 1 ? (
            <div className="flex flex-col gap-2">
              <p id="zona-titulo" className="text-sm font-semibold">
                Tu zona
              </p>
              <div
                id="order-zone"
                role="radiogroup"
                aria-labelledby="zona-titulo"
                tabIndex={-1}
                aria-invalid={fieldErrors["order-zone"] ? true : undefined}
                aria-describedby={fieldErrors["order-zone"] ? "order-zone-error" : undefined}
                className="grid gap-2 outline-none sm:grid-cols-2"
              >
                {config.zones.map((z) => (
                  <DeliveryOption
                    key={z.id}
                    name="zona"
                    value={z.id}
                    checked={zoneId === z.id}
                    onChange={(id) => {
                      setZoneId(id);
                      setFieldErrors((f) => withoutError(f, "order-zone"));
                    }}
                    title={z.name}
                    detail={`${z.area ? `${z.area} · ` : ""}Envío ${formatCurrency(z.fee)}`}
                    Icon={MapPin}
                  />
                ))}
              </div>
              <PdpFieldError id="order-zone-error" live={false}>{fieldErrors["order-zone"]}</PdpFieldError>
            </div>
          ) : (
            <p className="text-sm text-pdp-text-2">
              {zone ? `Entregamos en: ${zone.name}${zone.area ? ` (${zone.area})` : ""}.` : "Te lo llevamos a domicilio."}
            </p>
          )}
          {zoneDates.length > 0 && (
            <div className="flex flex-col gap-2">
              <p id="fecha-titulo" className="text-sm font-semibold">
                ¿Qué día te lo llevamos?
              </p>
              <div
                id="order-date"
                role="radiogroup"
                aria-labelledby="fecha-titulo"
                tabIndex={-1}
                aria-invalid={fieldErrors["order-date"] ? true : undefined}
                aria-describedby={fieldErrors["order-date"] ? "order-date-error" : undefined}
                className="grid grid-cols-2 gap-2 outline-none sm:grid-cols-3"
                data-testid="fechas-entrega"
              >
                {zoneDates.map((d) => {
                  // "Hoy" / "jueves 24 de diciembre", o "Lunes" / "28 de diciembre".
                  const text = formatDeliveryDate(d, config.today);
                  const [first, rest] = text.includes(", ")
                    ? text.split(", ")
                    : [text.slice(0, text.indexOf(" ")), text.slice(text.indexOf(" ") + 1)];
                  return (
                    <DeliveryOption
                      key={d}
                      name="fecha-entrega"
                      value={d}
                      checked={chosenDate === d}
                      onChange={(v) => {
                        setDeliveryDate(v);
                        setFieldErrors((f) => withoutError(f, "order-date"));
                      }}
                      title={first.charAt(0).toUpperCase() + first.slice(1)}
                      detail={rest}
                      Icon={CalendarDays}
                    />
                  );
                })}
              </div>
              <PdpFieldError id="order-date-error" live={false}>{fieldErrors["order-date"]}</PdpFieldError>
            </div>
          )}
          {!config.onlinePayment && (
            <p className="flex items-center gap-2 text-sm font-medium text-pdp-ink">
              <CircleCheck className="h-5 w-5 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
              Pagas al recibir tu pedido
            </p>
          )}
        </section>

        {config.onlinePayment && (
          <section aria-labelledby="pago-titulo" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4">
            <h2 id="pago-titulo" className="text-base font-semibold">
              ¿Cómo lo quieres pagar?
            </h2>
            <div role="radiogroup" aria-labelledby="pago-titulo" className="grid gap-2 sm:grid-cols-2">
              <DeliveryOption
                name="pago"
                value="AL_RECIBIR"
                checked={payment === "AL_RECIBIR"}
                onChange={() => setPayment("AL_RECIBIR")}
                title={fulfillment === "RECOGER" ? "Al recoger" : "Al recibir"}
                detail={config.paymentMethods.length > 0 ? sentenceCase(paymentMethodsPhrase(config.paymentMethods)) : "Pagas al tener tu pedido"}
                Icon={HandCoins}
              />
              <DeliveryOption
                name="pago"
                value="EN_LINEA"
                checked={payment === "EN_LINEA"}
                onChange={() => setPayment("EN_LINEA")}
                title="En línea, ahora"
                detail="Tarjeta de crédito o débito"
                Icon={CreditCard}
              />
            </div>
          </section>
        )}

        <section aria-labelledby="carrito-titulo" className="flex flex-col gap-3">
          {removedCount > 0 && (
            <PdpAlert tone="warning">
              {removedCount === 1 ? "Un producto ya no está disponible y se quitó" : `${removedCount} productos ya no están disponibles y se quitaron`}{" "}
              de tu carrito.
            </PdpAlert>
          )}
          <ul className="flex flex-col gap-3">
            {items.map(({ line, variant }) => {
              const over = line.quantity > variant.available;
              // Pieza única (1 en existencia): sin selector, salvo que el
              // carrito traiga de más y haya que bajarlo.
              const single = variant.available === 1 && line.quantity === 1;
              return (
                <li key={variant.id} className="flex gap-3 rounded-pdp-panel bg-pdp-surface p-3">
                  <div className={cn("relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-[18px] p-1.5", tintClass(variant.tint))}>
                    {variant.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={variant.imageUrl} alt="" width={96} height={96} className="h-full w-full rounded-[13px] bg-pdp-surface object-contain p-1.5" />
                    ) : (
                      <PawPrint className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/tienda/producto/${variant.productId}`}
                      className="line-clamp-2 text-[15px] font-medium leading-[19px] text-pdp-ink hover:underline"
                    >
                      {variant.productName}
                    </Link>
                    {variant.variantName.trim().toLowerCase() !== "única" && (
                      <p className="text-sm text-pdp-text-2">{variant.variantName}</p>
                    )}
                    {variant.available === 1 && <p className="text-xs font-medium text-pdp-ink">Pieza única</p>}
                    {variant.flash && variant.listPrice !== undefined && (
                      <p className="text-xs font-semibold text-pdp-ink" data-testid="carrito-oferta">
                        Oferta relámpago −{variant.flash.percent}%
                        {variant.flash.remaining !== null && line.quantity > variant.flash.remaining
                          ? ` · solo quedan ${variant.flash.remaining} en oferta`
                          : ""}
                      </p>
                    )}
                    <p className="text-[17px] font-bold tabular-nums">
                      {variant.listPrice !== undefined && (
                        <>
                          <s className="mr-1.5 text-sm font-medium text-pdp-text-2">
                            <span className="sr-only">Antes </span>
                            {formatCurrency(variant.listPrice * line.quantity)}
                          </s>
                          <span className="sr-only">Ahora </span>
                        </>
                      )}
                      {formatCurrency(variant.price * line.quantity)}
                    </p>
                    <div className="mt-auto flex items-center justify-between gap-2">
                      {single ? (
                        <span className="text-sm text-pdp-text-2">1 pieza</span>
                      ) : (
                        <QuantityStepper
                          size="sm"
                          itemName={variant.productName}
                          value={line.quantity}
                          canDecrement
                          canIncrement={line.quantity < variant.available}
                          onDecrement={() => setQuantity(variant.id, line.quantity - 1)}
                          onIncrement={() => setQuantity(variant.id, line.quantity + 1)}
                        />
                      )}
                      <button
                        type="button"
                        aria-label={`Quitar ${variant.productName}`}
                        className="inline-flex h-11 items-center px-2 text-sm text-pdp-text-2 underline-offset-2 hover:text-pdp-ink hover:underline"
                        onClick={() => remove(variant.id)}
                      >
                        Quitar
                      </button>
                    </div>
                    {over && (
                      <p className="flex items-center gap-1.5 text-[13px] font-medium text-pdp-ink">
                        {variant.available === 0 ? "Se agotó: quítalo para continuar." : onlyLeftLabel(variant.available)}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <CouponSection
          signedIn={customer !== null}
          coupons={coupons}
          points={points}
          selected={couponCode}
          applied={coupon}
          error={couponError}
          onSelect={(code) => {
            setCouponError(null);
            setCouponCode(code);
          }}
        />
      </div>

      <form onSubmit={handleReview} noValidate className="flex flex-col gap-4 self-start">
        <div className="flex flex-col gap-4 rounded-pdp-panel bg-pdp-surface p-4">
          <h2 className="text-base font-semibold">Tus datos</h2>
          <div className="flex flex-col gap-1.5">
            <PdpLabel htmlFor="order-name">Tu nombre</PdpLabel>
            <input
              id="order-name"
              autoComplete="name"
              maxLength={80}
              value={name}
              {...invalidProps("order-name", fieldErrors)}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((f) => withoutError(f, "order-name"));
              }}
              className={pdpInput}
            />
            <PdpFieldError id="order-name-error" live={false}>{fieldErrors["order-name"]}</PdpFieldError>
          </div>
          <div className="flex flex-col gap-1.5">
            <PdpLabel htmlFor="order-phone">Teléfono (WhatsApp)</PdpLabel>
            <input
              id="order-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="10 dígitos"
              maxLength={20}
              value={phone}
              {...invalidProps("order-phone", fieldErrors)}
              onChange={(e) => {
                setPhone(e.target.value);
                setFieldErrors((f) => withoutError(f, "order-phone"));
              }}
              className={pdpInput}
            />
            <PdpFieldError id="order-phone-error" live={false}>{fieldErrors["order-phone"]}</PdpFieldError>
            <p className="text-xs text-pdp-text-2">Al revisar tu pedido guardamos tu carrito con este número, por si no lo terminas.</p>
          </div>
          {fulfillment === "ENVIO" && (
            <div className="flex flex-col gap-1.5">
              <PdpLabel htmlFor="order-address">Dirección de entrega</PdpLabel>
              <textarea
                id="order-address"
                autoComplete="street-address"
                rows={3}
                maxLength={300}
                placeholder="Calle, número, colonia y referencias"
                value={address}
                {...invalidProps("order-address", fieldErrors)}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setFieldErrors((f) => withoutError(f, "order-address"));
                }}
                className={pdpTextarea}
              />
              <PdpFieldError id="order-address-error" live={false}>{fieldErrors["order-address"]}</PdpFieldError>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <PdpLabel htmlFor="order-notes">Notas (opcional)</PdpLabel>
            <input id="order-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className={pdpInput} />
          </div>

          <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
            <label htmlFor="order-website">No llenar</label>
            <input id="order-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
        </div>

        <div className="rounded-pdp-panel bg-pdp-surface p-4">
          <h2 className="sr-only">Resumen</h2>
          <Totals
            subtotal={subtotal}
            discount={couponPending ? null : discount}
            discountLabel={coupon?.label ?? null}
            shipping={shipping}
            fulfillment={fulfillment}
            deliveryFee={zone?.fee ?? config.zones[0]?.fee ?? 0}
            freeDeliveryFrom={(zone ?? (config.zones.length === 1 ? config.zones[0] : null))?.freeFrom ?? null}
            paymentMethods={config.paymentMethods}
            payOnline={payOnline}
          />
        </div>

        {errorBox}
        <button
          type="submit"
          className={cn(pdpPrimaryButton, "h-[60px] w-full rounded-[20px]")}
          disabled={overStock || couponPending || items.length === 0}
        >
          Revisar pedido
        </button>
        <Link href="/tienda" className={secondaryButton}>
          Seguir comprando
        </Link>
      </form>
      <div className="mt-4 md:col-span-2">
        <ComplementRow
          title="Agrega a tu pedido"
          products={complements.filter((p) => !p.variants.some((v) => lines.some((l) => l.variantId === v.id)))}
          testId="agrega-a-tu-pedido"
        />
      </div>
    </div>
  );
}

const secondaryButton =
  "inline-flex h-14 w-full items-center justify-center rounded-[20px] border-2 border-pdp-ink bg-pdp-surface px-6 text-base font-semibold text-pdp-ink hover:bg-pdp-bg";

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Subtotal, entrega y total (en el carrito y al confirmar).
function Totals({
  subtotal,
  discount,
  discountLabel,
  shipping,
  fulfillment,
  deliveryFee,
  freeDeliveryFrom,
  paymentMethods,
  payOnline,
}: {
  subtotal: number;
  // 0: sin cupón. null: calculándose.
  discount: number | null;
  discountLabel: string | null;
  // null: falta elegir la zona.
  shipping: number | null;
  fulfillment: "RECOGER" | "ENVIO";
  deliveryFee: number;
  freeDeliveryFrom: number | null;
  paymentMethods: string[];
  payOnline: boolean;
}) {
  const moment = payOnline ? "en línea" : fulfillment === "RECOGER" ? "al recoger" : "al recibir";
  // Cuánto falta para el envío gratis (solo si el envío cuesta y hay umbral).
  const freeShippingNote =
    fulfillment === "ENVIO" && deliveryFee > 0 && freeDeliveryFrom !== null
      ? subtotal >= freeDeliveryFrom
        ? { done: true, text: "¡Tu envío es gratis!" }
        : { done: false, text: `Te faltan ${formatCurrency(freeDeliveryFrom - subtotal)} para envío gratis.` }
      : null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <dl className="flex flex-col gap-2">
        <div className="flex justify-between">
          <dt className="text-pdp-text-2">Subtotal</dt>
          <dd className="font-medium tabular-nums">{formatCurrency(subtotal)}</dd>
        </div>
        {discount !== 0 && (
          <div className="flex justify-between gap-3" data-testid="resumen-descuento">
            <dt className="text-pdp-text-2">Descuento{discountLabel && ` · ${discountLabel}`}</dt>
            <dd className="font-medium tabular-nums">{discount === null ? "Calculando…" : `−${formatCurrency(discount)}`}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-pdp-text-2">{fulfillment === "ENVIO" ? "Envío" : "Entrega"}</dt>
          <dd className="font-medium tabular-nums">
            {shipping === null ? "Según tu zona" : shipping === 0 ? "Gratis" : formatCurrency(shipping)}
          </dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-pdp-border pt-3">
          <dt className="text-base font-semibold">Total a pagar {moment}</dt>
          <dd className="text-[22px] font-bold tabular-nums">{formatCurrency(Math.max(0, subtotal - (discount ?? 0)) + (shipping ?? 0))}</dd>
        </div>
      </dl>
      {freeShippingNote && (
        <p
          className={cn(
            "rounded-[12px] px-3 py-2 text-sm font-medium",
            freeShippingNote.done ? "bg-pdp-tint-3 text-pdp-ink" : "bg-pdp-bg text-pdp-ink"
          )}
        >
          {freeShippingNote.text}
        </p>
      )}
      {payOnline && (
        <p className="text-xs text-pdp-text-2">
          Pagas con tarjeta en la página segura de Clip. Tienes {PAY_WINDOW_MINUTES} minutos para pagar; mientras, te apartamos tus piezas.
        </p>
      )}
      {!payOnline && paymentMethods.length > 0 && (
        <p className="text-xs text-pdp-text-2">
          Pagas {moment}: {paymentMethodsPhrase(paymentMethods)}.
        </p>
      )}
    </div>
  );
}

export type StoreCoupon = { code: string; label: string; expiresAt: string | null };
export type StorePoints = { points: number; enabled: boolean; minPurchase: number };
type AppliedCoupon = { code: string; label: string; discount: number };

async function quoteCoupon(code: string, items: { variantId: string; quantity: number }[]): Promise<AppliedCoupon | { error: string }> {
  try {
    const res = await fetch("/api/tienda/cupon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Los puntos se cotizan en la misma ruta que los cupones.
      body: JSON.stringify(code === STORE_POINTS_CODE ? { points: true, items } : { code, items }),
    });
    const data = (await res.json()) as { ok: boolean; error?: string } & AppliedCoupon;
    if (data.ok) return { code: data.code, label: data.label, discount: data.discount };
    return { error: data.error ?? "No se pudo calcular tu descuento." };
  } catch {
    return { error: "No hay conexión y no pudimos calcular tu descuento." };
  }
}

// "Tus descuentos": con sesión, sus cupones (se elige uno); sin sesión, el
// enlace para entrar y volver aquí (el carrito vive en el navegador). Los
// códigos generales se escriben, con o sin sesión.
function CouponSection({
  signedIn,
  coupons,
  points,
  selected,
  applied,
  error,
  onSelect,
}: {
  signedIn: boolean;
  coupons: StoreCoupon[];
  points: StorePoints | null;
  selected: string | null;
  applied: AppliedCoupon | null;
  error: string | null;
  onSelect: (code: string | null) => void;
}) {
  const [typed, setTyped] = useState("");
  // Sus puntos se eligen como un cupón más: uno u otro, nunca los dos.
  const canUsePoints = points !== null && points.enabled && points.points > 0;
  const ownSelected = coupons.some((c) => c.code === selected) || (canUsePoints && selected === STORE_POINTS_CODE);
  // Un código general aplicado (no es uno de sus cupones).
  const generalCode = selected !== null && !ownSelected ? selected : null;
  function applyTyped() {
    const code = typed.trim().toUpperCase().replace(/\s+/g, "");
    if (!code) return;
    onSelect(code);
    setTyped("");
  }
  return (
    <section aria-labelledby="descuentos-titulo" className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4" data-testid="tus-descuentos">
      <h2 id="descuentos-titulo" className="text-base font-semibold">
        Tus descuentos
      </h2>
      {!signedIn ? (
        <Link href="/cuenta/entrar?volver=carrito" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">
          Entra a tu cuenta para usar tus descuentos
        </Link>
      ) : coupons.length === 0 && !canUsePoints ? (
        <p className="text-sm text-pdp-text-2">Por ahora no tienes cupones para usar aquí.</p>
      ) : (
        <div role="radiogroup" aria-labelledby="descuentos-titulo" className="grid gap-2 sm:grid-cols-2">
          {coupons.map((c) => (
            <DeliveryOption
              key={c.code}
              name="cupon"
              value={c.code}
              checked={selected === c.code}
              onChange={onSelect}
              title={c.label}
              detail={c.expiresAt ? `Vence el ${formatDate(c.expiresAt)}` : c.code}
              Icon={TicketPercent}
            />
          ))}
          {canUsePoints && (
            <DeliveryOption
              name="cupon"
              value={STORE_POINTS_CODE}
              checked={selected === STORE_POINTS_CODE}
              onChange={onSelect}
              title="Usar mis puntos"
              detail={`Tienes ${points.points.toLocaleString("es-MX")} pts · compras desde ${formatCurrency(points.minPurchase)}`}
              Icon={Gift}
            />
          )}
          <DeliveryOption
            name="cupon"
            value=""
            checked={selected === null}
            onChange={() => onSelect(null)}
            title="Sin descuento"
            detail={coupons.length > 0 ? "Guardar mis cupones" : "Guardar mis puntos"}
            Icon={Ticket}
          />
        </div>
      )}
      {generalCode ? (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-pdp-bg px-3 py-1 text-sm">
          <span>
            Código <span className="font-mono font-semibold">{generalCode}</span>
            {applied && ` · ${applied.label}`}
          </span>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="inline-flex h-11 items-center px-2 text-sm underline underline-offset-2"
            aria-label={`Quitar el código ${generalCode}`}
          >
            Quitar
          </button>
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <PdpLabel htmlFor="order-coupon">¿Tienes un código?</PdpLabel>
          <div className="flex gap-2">
            <input
              id="order-coupon"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                applyTyped();
              }}
              className={cn(pdpInput, "min-w-0 flex-1 uppercase")}
            />
            <button
              type="button"
              onClick={applyTyped}
              disabled={!typed.trim()}
              className="inline-flex flex-shrink-0 items-center justify-center rounded-pdp-btn border-2 border-pdp-ink bg-pdp-surface px-5 text-sm font-semibold text-pdp-ink hover:bg-pdp-bg disabled:opacity-50"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}
      <p role="status" className="text-sm font-medium empty:hidden">
        {applied
          ? applied.code === STORE_POINTS_CODE
            ? `Tus puntos pagan ${formatCurrency(applied.discount)}.`
            : `Te descontamos ${formatCurrency(applied.discount)}.`
          : selected
            ? "Calculando tu descuento…"
            : null}
      </p>
      {error && <PdpAlert>{error}</PdpAlert>}
    </section>
  );
}

// Pantalla mientras se envía el pedido: huellas que caminan y el aviso.
// Se queda hasta que abre la página del pedido.
function PreparingOrder({ payOnline }: { payOnline: boolean }) {
  return (
    <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-6 py-14 text-center">
      <span className="relative inline-flex h-28 w-28 items-center justify-center rounded-full bg-pdp-honey">
        <ShoppingBag className="h-12 w-12 text-pdp-ink motion-safe:animate-bounce" strokeWidth={2} aria-hidden="true" />
      </span>
      <div className="flex items-center gap-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <PawPrint
            key={i}
            className="h-6 w-6 text-pdp-caramel-dark motion-safe:animate-pulse"
            style={{ animationDelay: `${i * 250}ms` }}
            strokeWidth={2}
          />
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-2xl font-semibold">{payOnline ? "Te llevamos a pagar…" : "Estamos preparando tu pedido…"}</p>
        <p className="text-sm text-pdp-text-2">Un momento, no cierres esta página.</p>
      </div>
    </div>
  );
}
