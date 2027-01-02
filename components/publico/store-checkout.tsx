"use client";

import { LoyaltyStrip, type LoyaltyStripData } from "./loyalty-strip";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Banknote, CalendarDays, ChevronLeft, Clock, CreditCard, HandCoins, MapPin, PackageCheck, PawPrint, ShoppingBag, Ticket, TicketPercent } from "lucide-react";
import { formatDeliveryDate, formatTimeSlot, type DeliveryDay } from "@/lib/delivery-schedule-shared";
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
import { addressRoom, joinAddress, splitAddress } from "@/lib/delivery-address";
import { cn, formatCurrency, formatStorePrice } from "@/lib/utils";
import { displayAddress, mapsUrl, paymentMethodsPhrase } from "@/lib/store-text";
import { tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { CartEmpty, CartLines, cartPrimaryButton, hasVariantName, ShippingBar, UndoRemove } from "./cart-parts";
import { CartSuggestion } from "./complement-row";
import { CART_HREF, CartTotal, ORDER_HREF, ORDER_STEP_HREF, PointsError } from "./store-cart-panel";
import { ProductPhoto } from "./product-photo";
import { PointsStrip, PointsTotal, setStorePoints, useCartPoints, useStorePoints } from "./points-strip";
import { useCartItems, type CartItem } from "./use-cart-items";
import { trackStoreEvent } from "./store-analytics";
import { readPendingPayment, savePendingPayment } from "./pending-payment";
import { celebrateOrder } from "./order-celebration";
import { DeliveryOption } from "./delivery-option";
import { CheckoutChoice, CheckoutProgress } from "./checkout-choice";
import { clearDraft, readDraft, saveDraft } from "./checkout-draft";
import { DISCOUNT_UNAVAILABLE, readDiscountReply } from "./discount-reply";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import { cartShipping, deliveryFeeFor } from "@/lib/delivery-zones-shared";
import { StoreCrumbs } from "./store-crumbs";
import { PdpAlert, PdpFieldError, PdpLabel, pdpInput } from "./pdp-field";

export type StoreCheckoutConfig = {
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  // Zonas activas (Administración → Envíos), de la más barata a la más cara.
  // homeDelivery/points: a domicilio y/o en puntos de entrega. days: próximos
  // días de reparto con sus horarios; vacío = sin fecha.
  // freeFrom: envío gratis desde ese subtotal en la zona (null = sin).
  zones: { id: string; name: string; area: string | null; fee: number; freeFrom: number | null; homeDelivery: boolean; points: string[]; days: DeliveryDay[] }[];
  // Hoy en la zona del negocio, para decir "hoy"/"mañana".
  today?: string;
  storeAddress: string | null;
  storeHours: string | null;
  // Formas de pago al recibir (configuración de la tienda, Regla 0).
  paymentMethods: string[];
  // Pagar en línea con Clip (lib/clip.ts isOnlinePaymentReady).
  onlinePayment: boolean;
};

type Step = "entrega" | "datos" | "pago";
const STEP_LABELS: Record<Step, string> = { entrega: "Entrega", datos: "Tus datos", pago: "Pago" };
// "Me lo llevan a mi casa" en la pregunta de dónde; lo demás es el nombre de
// un punto de entrega.
const HOME = "domicilio";

// Carrito y, al tocar "Pedir", el pedido por pasos: entrega, datos y pago, una
// cosa a la vez. Precios y existencias se consultan al abrir (y el servidor los
// vuelve a validar al pedir, lib/online-store.ts).
export function StoreCheckout({
  config,
  customer = null,
  loyalty = null,
  coupons = [],
}: {
  config: StoreCheckoutConfig;
  // Franja de lealtad (sin sesión y con texto configurado).
  loyalty?: LoyaltyStripData | null;
  // Con sesión de la cuenta: sus datos guardados ya vienen escritos.
  customer?: { name: string; phone: string | null; address: string | null } | null;
  // Con sesión: sus cupones vigentes (lib/online-store.ts listStoreCoupons).
  coupons?: StoreCoupon[];
}) {
  const router = useRouter();
  const clear = useStoreCart((s) => s.clear);
  const [hydrated, setHydrated] = useState(false);
  // Sube cuando el servidor avisa que algo cambió: recarga precios y cupón.
  const [refresh, setRefresh] = useState(0);
  const { lines, items, loaded, error: loadError, removedCount, suggestion, subtotal, overStock } = useCartItems(hydrated, refresh);
  // El carrito es /tienda/carrito; el pedido, la misma página con ?pedir=1,
  // ?pedir=datos y ?pedir=pago (así "atrás" regresa al paso anterior y no se
  // pierde lo escrito).
  const asked = useSearchParams().get("pedir");
  const ordering = asked !== null;

  // "" = todavía no elige.
  const [fulfillmentChoice, setFulfillment] = useState<"RECOGER" | "ENVIO" | "">("");
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  // "Calle, número y colonia" y "¿Cómo llegamos?": se guardan juntas
  // (lib/delivery-address.ts).
  const [street, setStreet] = useState(() => splitAddress(customer?.address).street);
  const [hint, setHint] = useState(() => splitAddress(customer?.address).hint);
  const [zoneChoice, setZoneId] = useState("");
  // HOME o el nombre del punto de entrega.
  const [placeChoice, setPlace] = useState("");
  const [dateChoice, setDeliveryDate] = useState("");
  const [timeChoice, setDeliveryTime] = useState("");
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
  // Pedido aceptado: la animación se queda hasta abrir la página del pedido.
  const [placed, setPlaced] = useState(false);
  // Un solo cupón o código por pedido. El servidor dice cuánto descuenta
  // (/api/tienda/cupon) y se vuelve a preguntar si cambia el carrito.
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  // Puntos o cupón, nunca los dos (points-strip.tsx).
  const points = useCartPoints(items, hydrated && loaded, refresh);
  const [replaced, setReplaced] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  // Un doble toque no manda dos pedidos (el estado tarda en llegar).
  const busy = useRef(false);
  // Respaldo del carrito: lo último que se guardó y si sigue en camino.
  const backup = useRef<{ key: string; request: Promise<unknown> }>({ key: "", request: Promise.resolve() });
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Si regresa de la página de Clip con "atrás", el navegador puede devolver
  // esta página como se quedó: se quita la animación y se avisa del pedido.
  useEffect(() => {
    setPendingToken(readPendingPayment());
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setPlaced(false);
      setSending(false);
      busy.current = false;
      setPendingToken(readPendingPayment());
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Lo que se resuelve solo cuando hay una sola opción.
  const fulfillment = !config.pickupEnabled ? "ENVIO" : !config.deliveryEnabled ? "RECOGER" : fulfillmentChoice;
  const delivering = fulfillment === "ENVIO";
  const zone = (delivering && (config.zones.length === 1 ? config.zones[0] : config.zones.find((z) => z.id === zoneChoice))) || null;
  const places = zone ? [...(zone.homeDelivery ? [HOME] : []), ...zone.points] : [];
  const place = places.length === 1 ? places[0] : places.includes(placeChoice) ? placeChoice : "";
  const atHome = place === HOME;
  const days = zone?.days ?? [];
  const day = (days.length === 1 ? days[0] : days.find((d) => d.date === dateChoice)) ?? null;
  const times = day?.times ?? [];
  const time = times.length === 1 ? times[0] : times.includes(timeChoice) ? timeChoice : "";

  // Sin nada que elegir (una sola forma, zona, lugar y día), no hay paso.
  const choosesDelivery =
    (config.pickupEnabled && config.deliveryEnabled) ||
    (config.deliveryEnabled &&
      (config.zones.length > 1 ||
        config.zones.some((z) => z.points.length + (z.homeDelivery ? 1 : 0) > 1 || z.days.length > 1 || z.days.some((d) => d.times.length > 1))));
  const steps: Step[] = choosesDelivery ? ["entrega", "datos", "pago"] : ["datos", "pago"];

  // Las mismas reglas que lib/online-store.ts, de cada paso.
  const stepErrors: Record<Step, FieldErrors> = {
    entrega: collectErrors({
      "order-fulfillment": fulfillment ? null : "Elige cómo lo quieres recibir.",
      "order-zone": delivering && !zone ? "Elige tu zona de entrega." : null,
      "order-place": zone && !place ? "Elige dónde te lo entregamos." : null,
      "order-date": place && days.length > 0 && !day ? "Elige qué día quieres recibir tu pedido." : null,
      "order-time": place && times.length > 0 && !time ? "Elige a qué hora quieres recibir tu pedido." : null,
    }),
    datos: collectErrors({
      "order-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Tu teléfono es obligatorio." }),
      "order-name": requiredProblem(name, "Tu nombre es obligatorio."),
      "order-address": delivering && atHome ? requiredProblem(street, "La dirección de entrega es obligatoria.") : null,
    }),
    pago: collectErrors({ "order-privacy": privacyAccepted ? null : "Acéptalos para pedir." }),
  };
  // No se salta un paso a medias (enlace guardado, recargar, otra zona).
  const wanted = steps.find((s) => s === asked) ?? steps[0];
  const incomplete = steps.find((s) => s !== "pago" && Object.keys(stepErrors[s]).length > 0);
  const step = incomplete && steps.indexOf(incomplete) < steps.indexOf(wanted) ? incomplete : wanted;
  const stepIndex = steps.indexOf(step);
  useEffect(() => {
    if (ordering && hydrated && step !== wanted) window.history.replaceState(null, "", ORDER_STEP_HREF[step]);
  }, [ordering, hydrated, step, wanted]);

  // Al cambiar de paso: arriba de la página y el foco en el título.
  const view = ordering ? step : "carrito";
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    setFieldErrors({});
    setError(null);
    window.scrollTo(0, 0);
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [view]);

  // Al elegir en el paso de entrega: a la vista y con el foco lo que sigue.
  const [chosen, setChosen] = useState(0);
  useEffect(() => {
    if (chosen === 0) return;
    const next = formRef.current?.querySelector<HTMLElement>('[data-pregunta="abierta"]') ?? formRef.current?.querySelector<HTMLElement>("[data-continuar]");
    const target = next?.querySelector<HTMLElement>('[role="group"]') ?? next;
    target?.focus({ preventScroll: true });
    if (next?.dataset.pregunta) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      next.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }, [chosen]);

  // Lo elegido y escrito sobrevive a recargar y a entrar a la cuenta.
  useEffect(() => {
    if (!hydrated || !ordering || placed) return;
    saveDraft({
      fulfillment: fulfillmentChoice,
      zoneId: zoneChoice,
      place: placeChoice,
      date: dateChoice,
      time: timeChoice,
      name,
      phone,
      street,
      hint,
      notes,
      payment,
    });
  }, [hydrated, ordering, placed, fulfillmentChoice, zoneChoice, placeChoice, dateChoice, timeChoice, name, phone, street, hint, notes, payment]);

  // El carrito se rehidrata en StoreNav; aquí se espera a que termine. Con
  // ?recuperar=<token> (recordatorio de carrito sin terminar,
  // lib/saved-carts.ts) se agregan antes las piezas guardadas; con
  // ?cupon=<código> el cupón queda puesto.
  useEffect(() => {
    let cancelled = false;
    const done = async () => {
      const draft = readDraft();
      if (draft.fulfillment === "RECOGER" || draft.fulfillment === "ENVIO") setFulfillment(draft.fulfillment);
      if (draft.zoneId) setZoneId(draft.zoneId);
      if (draft.place) setPlace(draft.place);
      if (draft.date) setDeliveryDate(draft.date);
      if (draft.time) setDeliveryTime(draft.time);
      if (draft.name) setName(draft.name);
      if (draft.phone) setPhone(draft.phone);
      if (draft.street) {
        setStreet(draft.street);
        setHint(draft.hint ?? "");
      }
      if (draft.notes) setNotes(draft.notes);
      if (draft.payment === "EN_LINEA") setPayment("EN_LINEA");
      const params = new URLSearchParams(window.location.search);
      const token = params.get("recuperar");
      const linkCoupon = cleanCode(params.get("cupon") ?? "");
      if (linkCoupon) setCouponCode(linkCoupon);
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
      }
      if (token || linkCoupon) {
        window.history.replaceState(null, "", params.has("pedir") ? `${CART_HREF}?pedir=${encodeURIComponent(params.get("pedir") ?? "1")}` : CART_HREF);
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

  // Descuento del cupón elegido para lo que hay ahora en el carrito. Si ya no
  // se puede usar, se quita y se dice por qué.
  const cartKey = items
    .map(({ line, variant }) => `${variant.id}:${line.quantity}:${variant.price}`)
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
        // Hasta que el cupón sí vale: uno que no sirve no apaga los puntos.
        if (useStorePoints.getState().on) {
          setStorePoints(false);
          setReplaced(true);
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [couponCode, cartKey, hydrated, refresh]);

  if (sending || placed) return <PreparingOrder payOnline={payOnline} />;
  if (!hydrated || (!loaded && !loadError)) {
    return (
      <p data-vista="carrito" className="py-10 text-center text-lg text-pdp-text-2">
        Cargando tu carrito…
      </p>
    );
  }
  if (loadError) {
    return <PdpAlert>No pudimos cargar tu carrito. Revisa tu conexión y recarga la página.</PdpAlert>;
  }

  // null: sin forma de entrega o sin zona elegida todavía.
  const shipping = fulfillment === "RECOGER" ? 0 : zone ? deliveryFeeFor(subtotal, zone.fee, zone.freeFrom) : null;
  const usingPoints = points.on && !coupon;
  const discount = coupon?.discount ?? points.discount;
  // Elegido pero aún sin calcular: no se avanza con un total a medias.
  const couponPending = (couponCode !== null && coupon === null) || (usingPoints && points.pending);
  const total = Math.round((subtotal - discount + (shipping ?? 0)) * 100) / 100;

  const togglePoints = (on: boolean) => {
    setError(null);
    setReplaced(false);
    if (on) {
      setCouponCode(null);
      setCoupon(null);
      setCouponError(null);
    }
    setStorePoints(on);
  };
  const replacedNotice = (
    <p role="status" className="text-base font-semibold empty:hidden">
      {replaced ? "El cupón reemplaza a tus puntos" : null}
    </p>
  );

  const pendingNotice = pendingToken && (
    <PdpAlert tone="warning">
      Tienes un pedido esperando tu pago.{" "}
      <Link href={`/tienda/pedido/${pendingToken}`} className="font-semibold underline underline-offset-2">
        Ver y pagar
      </Link>
    </PdpAlert>
  );
  const removedNotice = removedCount > 0 && (
    <PdpAlert tone="warning">
      {removedCount === 1 ? "Un producto ya no está disponible y se quitó" : `${removedCount} productos ya no están disponibles y se quitaron`}{" "}
      de tu carrito.
    </PdpAlert>
  );

  if (!ordering || lines.length === 0) {
    const delivery = { enabled: config.deliveryEnabled, zones: config.zones };
    const cartFee = cartShipping(subtotal, delivery);
    const back = "inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface";
    return (
      <div data-vista="carrito" className="-mx-1 flex min-h-dvh flex-col gap-3.5 pt-3 md:mx-auto md:min-h-[calc(100dvh-5rem)] md:max-w-[760px]">
        <StoreCrumbs className="-mb-2 max-md:hidden" items={[{ label: "Tienda", href: "/tienda" }, { label: "Carrito" }]} />
        <div className="flex items-center gap-3">
          <Link href="/tienda" aria-label="Volver a la tienda" className={back}>
            <ChevronLeft className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
          </Link>
          {lines.length > 0 && (
            <h1 ref={stepHeadingRef} tabIndex={-1} className="text-[30px] font-bold leading-9 tracking-[-0.5px] outline-none">
              Tu carrito
            </h1>
          )}
        </div>
        {pendingNotice}
        {removedNotice}
        <UndoRemove />
        {lines.length === 0 ? (
          <CartEmpty>
            <Link href="/tienda" className={cn(cartPrimaryButton, "max-w-[340px]")}>
              Ver la tienda
            </Link>
          </CartEmpty>
        ) : (
          <>
            <ShippingBar subtotal={subtotal} delivery={delivery} />
            <CartLines items={items} />
            <PointsStrip points={points} loginHref="/cuenta/entrar?volver=carrito" onToggle={togglePoints} />
            <PointsError points={points} />
            {replacedNotice}
            {couponError && <PdpAlert>{couponError}</PdpAlert>}
          </>
        )}
        <CartSuggestion product={lines.length > 0 ? suggestion : null} />
        {lines.length > 0 && (
          <>
            <LoyaltyStrip data={loyalty} />
            <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-3 rounded-t-[26px] border-t border-pdp-border bg-pdp-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 md:mx-0 md:border-x md:px-6 md:pb-6">
              <CartTotal
                label={cartFee.label}
                total={couponPending ? "…" : formatStorePrice(Math.round((subtotal - discount + cartFee.fee) * 100) / 100)}
                points={usingPoints ? discount : 0}
                coupon={coupon?.discount}
              />
              <button
                type="button"
                disabled={overStock || items.length === 0}
                onClick={() => window.history.pushState(null, "", ORDER_HREF)}
                className={cn(cartPrimaryButton, "disabled:opacity-40")}
              >
                Pedir
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  // Respaldo del carrito, para recordárselo si no termina: en cuanto hay
  // nombre y teléfono, y otra vez solo si algo cambió.
  function backupCart() {
    if (requiredProblem(name, "x", 2) || phoneProblem(phone, { required: true }) || items.length === 0) return;
    const body = JSON.stringify({ name, phone, website, lines: items.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity })) });
    if (backup.current.key === body) return;
    const request = fetch("/api/tienda/carrito", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => {});
    backup.current = { key: body, request };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    setError(null);
    backupCart();
    // S2: todos los campos del paso a la vez.
    const errors = stepErrors[step];
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, Object.keys(errors));
      return;
    }
    if (step !== "pago") {
      window.history.pushState(null, "", ORDER_STEP_HREF[steps[stepIndex + 1]]);
      return;
    }
    const problem = overStock
      ? "Ya no hay tantas piezas: ajusta tu carrito para pedir."
      : couponPending
        ? "Estamos calculando tu descuento. Intenta de nuevo en un momento."
        : null;
    if (problem) {
      setError(problem);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    void placeOrder();
  }

  // Envía el pedido. La animación dura al menos un momento para que
  // se alcance a leer, aunque el servidor conteste al instante.
  async function placeOrder() {
    busy.current = true;
    setSending(true);
    const minimum = new Promise((resolve) => setTimeout(resolve, 2200));
    try {
      // Que el respaldo no llegue después del pedido: quedaría "sin terminar".
      await Promise.race([backup.current.request, new Promise((resolve) => setTimeout(resolve, 3000))]);
      const [res] = await Promise.all([
        fetch("/api/tienda/pedido", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: items.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity })),
            fulfillment,
            name,
            phone,
            address: delivering && atHome ? joinAddress(street, hint) : undefined,
            deliveryZoneId: zone?.id,
            deliveryPoint: delivering && !atHome ? place : undefined,
            deliveryDate: day?.date,
            deliveryTime: time || undefined,
            notes,
            payment: payOnline ? "EN_LINEA" : "AL_RECIBIR",
            // Con cupón o puntos: el total que está viendo; si ya no es
            // ese, el servidor no toma el pedido.
            ...(coupon
              ? { couponCode: coupon.code, expectedTotal: total }
              : usingPoints
                ? { usePoints: true, expectedTotal: total }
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
        clearDraft();
        setPlaced(true);
        window.location.assign(data.paymentUrl);
        return;
      }
      if (data?.ok && data.publicToken) {
        trackStoreEvent("PEDIDO", { orderToken: data.publicToken });
        celebrateOrder(data.publicToken);
        setPlaced(true);
        clearDraft();
        setStorePoints(false);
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
    busy.current = false;
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  // El resumen de campos se calcula de los errores que quedan: al corregir
  // la zona (o el campo) desaparece, en vez de seguir diciendo "Revisa el
  // campo marcado." hasta el siguiente intento.
  const fieldCount = Object.keys(fieldErrors).length;
  // Si el cupón dejó de valer, el motivo ya sale junto al cupón.
  const shownError =
    error && (couponError || points.error) ? "Quitamos el descuento: revisa tu total." : (error ?? (fieldCount > 0 ? errorSummary(fieldErrors) : null));
  const errorBox = shownError && (
    <div ref={errorRef} tabIndex={-1} className="outline-none">
      <PdpAlert>{shownError}</PdpAlert>
    </div>
  );

  const field = (id: string) => ({ id, ...invalidProps(id, fieldErrors) });
  const corrected = (id: string) => setFieldErrors((f) => withoutError(f, id));
  const freeFrom = zone?.freeFrom ?? null;
  const missingForFree = zone && zone.fee > 0 && freeFrom !== null && subtotal < freeFrom ? freeFrom - subtotal : 0;
  // Sin zona o con el descuento a medias, el botón no dice un total que cambia.
  const totalText = shipping === null || couponPending ? null : formatStorePrice(total);
  const moment = fulfillment === "RECOGER" ? "al recoger" : "al recibir";
  const title = step === "entrega" ? "¿Cómo lo quieres recibir?" : step === "datos" ? "¿Para quién es?" : "Revisa y confirma";
  const when = day && `${sentenceCase(formatDeliveryDate(day.date, config.today))}${time ? `, de ${formatTimeSlot(time)}` : ""}`;
  // Cada respuesta cierra su pregunta y muestra la siguiente.
  const answer = (id: string, apply: () => void) => {
    apply();
    corrected(id);
    setChosen((n) => n + 1);
  };
  const backHref = stepIndex === 0 ? CART_HREF : ORDER_STEP_HREF[steps[stepIndex - 1]];

  return (
    <form
      ref={formRef}
      data-vista="carrito"
      data-paso={step}
      onSubmit={handleSubmit}
      onBlur={backupCart}
      noValidate
      className="-mx-1 flex flex-col gap-4 pb-40 pt-3 md:mx-auto md:w-full md:max-w-[640px] md:pb-10"
    >
      <div className="flex items-center gap-3">
        <Link
          href={backHref}
          aria-label={stepIndex === 0 ? "Volver a tu carrito" : `Volver a ${STEP_LABELS[steps[stepIndex - 1]]}`}
          className="inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
        >
          <ChevronLeft className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <CheckoutProgress steps={steps.map((s) => STEP_LABELS[s])} current={stepIndex} />
        </div>
      </div>
      <h1
        ref={stepHeadingRef}
        tabIndex={-1}
        className="text-balance text-[32px] font-bold leading-[1.08] tracking-[-0.6px] outline-none md:text-[44px] md:tracking-[-1px]"
      >
        {title}
      </h1>
      {pendingNotice}
      {removedNotice}
      {overStock && (
        <PdpAlert tone="warning">
          Ya no hay tantas piezas.{" "}
          <Link href={CART_HREF} className="font-semibold underline underline-offset-2">
            Ajusta tu carrito
          </Link>
        </PdpAlert>
      )}

      {step === "entrega" && (
        <div className={cn(PANEL, "gap-6")}>
          {config.pickupEnabled && config.deliveryEnabled && (
            <CheckoutChoice
              id="order-fulfillment"
              title="Elige una opción"
              value={fulfillment}
              onChoose={(v) => answer("order-fulfillment", () => setFulfillment(v === "RECOGER" ? "RECOGER" : "ENVIO"))}
              Icon={PackageCheck}
              error={fieldErrors["order-fulfillment"]}
              options={[
                { value: "RECOGER", title: "Recoger en tienda", detail: config.storeAddress ? displayAddress(config.storeAddress) : "En la tienda" },
                config.zones.some((z) => z.points.length > 0)
                  ? { value: "ENVIO", title: "Envío", detail: "A tu casa o a un punto de entrega" }
                  : { value: "ENVIO", title: "Envío a domicilio", detail: "Te lo llevamos" },
              ]}
            />
          )}
          {fulfillment === "RECOGER" && <PickupInfo config={config} />}
          {delivering && config.zones.length > 1 && (
            <CheckoutChoice
              id="order-zone"
              title="¿En qué zona estás?"
              value={zone?.id ?? ""}
              onChoose={(v) => answer("order-zone", () => setZoneId(v))}
              Icon={MapPin}
              error={fieldErrors["order-zone"]}
              options={config.zones.map((z) => ({
                value: z.id,
                title: z.name,
                detail: `${z.area ? `${z.area} · ` : ""}${z.fee === 0 ? "Envío gratis" : `Envío ${formatStorePrice(z.fee)}`}`,
              }))}
            />
          )}
          {zone && (places.length > 1 || !atHome) && (
            <CheckoutChoice
              key={`lugar-${zone.id}`}
              id="order-place"
              title={zone.homeDelivery ? "¿Dónde te lo entregamos?" : "Punto de entrega"}
              value={place}
              onChoose={(v) => answer("order-place", () => setPlace(v))}
              Icon={MapPin}
              error={fieldErrors["order-place"]}
              options={places.map((p) =>
                p === HOME ? { value: p, title: "En mi domicilio", detail: "Te lo llevamos hasta tu puerta" } : { value: p, title: p, detail: "Punto de entrega" }
              )}
            />
          )}
          {place && days.length > 0 && (
            <CheckoutChoice
              key={`dia-${zone?.id}`}
              id="order-date"
              title={atHome ? "¿Qué día te lo llevamos?" : "¿Qué día lo recoges?"}
              value={day?.date ?? ""}
              onChoose={(v) => answer("order-date", () => setDeliveryDate(v))}
              Icon={CalendarDays}
              columns
              error={fieldErrors["order-date"]}
              options={days.map((d) => {
                // "Hoy" / "jueves 24 de diciembre", o "Lunes" / "28 de diciembre".
                const text = formatDeliveryDate(d.date, config.today);
                const [first, rest] = text.includes(", ")
                  ? text.split(", ")
                  : [text.slice(0, text.indexOf(" ")), text.slice(text.indexOf(" ") + 1)];
                return { value: d.date, title: sentenceCase(first), detail: rest };
              })}
            />
          )}
          {place && day && times.length > 0 && (
            <CheckoutChoice
              key={`hora-${zone?.id}-${day.date}`}
              id="order-time"
              title="¿A qué hora?"
              value={time}
              onChoose={(v) => answer("order-time", () => setDeliveryTime(v))}
              Icon={Clock}
              columns
              error={fieldErrors["order-time"]}
              options={times.map((t) => ({ value: t, title: `De ${formatTimeSlot(t)}` }))}
            />
          )}
        </div>
      )}

      {step === "datos" && (
        <section aria-label="Tus datos" className={cn(PANEL, "gap-3.5")}>
          <div className="flex flex-col gap-1.5">
            <PdpLabel htmlFor="order-phone" className={LABEL}>
              Tu WhatsApp
            </PdpLabel>
            <input
              {...field("order-phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="10 dígitos"
              maxLength={20}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                corrected("order-phone");
              }}
              className={INPUT}
            />
            <PdpFieldError id="order-phone-error" live={false}>{fieldErrors["order-phone"]}</PdpFieldError>
            <p className="text-base leading-5 text-pdp-text-2">Guardamos tu carrito con este número, por si no lo terminas.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <PdpLabel htmlFor="order-name" className={LABEL}>
              Tu nombre
            </PdpLabel>
            <input
              {...field("order-name")}
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                corrected("order-name");
              }}
              className={INPUT}
            />
            <PdpFieldError id="order-name-error" live={false}>{fieldErrors["order-name"]}</PdpFieldError>
          </div>
          {delivering && atHome && (
            <>
              <div className="flex flex-col gap-1.5">
                <PdpLabel htmlFor="order-address" className={LABEL}>
                  Calle, número y colonia
                </PdpLabel>
                <input
                  {...field("order-address")}
                  autoComplete="street-address"
                  maxLength={addressRoom(hint)}
                  value={street}
                  onChange={(e) => {
                    setStreet(e.target.value);
                    corrected("order-address");
                  }}
                  className={INPUT}
                />
                <PdpFieldError id="order-address-error" live={false}>{fieldErrors["order-address"]}</PdpFieldError>
              </div>
              <div className="flex flex-col gap-1.5">
                <PdpLabel htmlFor="order-hint" className={LABEL}>
                  ¿Cómo llegamos? (opcional)
                </PdpLabel>
                <input
                  id="order-hint"
                  autoComplete="off"
                  maxLength={addressRoom(street)}
                  placeholder="Portón verde, tocar fuerte"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  className={INPUT}
                />
              </div>
              {zone && config.zones.length === 1 && (
                <p className="text-base text-pdp-text-2">
                  Entregamos en {zone.name}
                  {zone.area ? ` (${zone.area})` : ""}.
                </p>
              )}
            </>
          )}
          <details>
            <summary className={FOLD}>Agregar una nota</summary>
            <div className="flex flex-col gap-1.5 pb-1">
              <PdpLabel htmlFor="order-notes" className="sr-only">
                Nota para tu pedido
              </PdpLabel>
              <input id="order-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className={INPUT} />
            </div>
          </details>
          <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
            <label htmlFor="order-website">No llenar</label>
            <input id="order-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
        </section>
      )}

      {step === "pago" && (
        <>
          <section aria-label="Entrega" className={cn(PANEL, "gap-3")} data-testid="pedir-entrega">
            {fulfillment === "RECOGER" ? (
              <PickupInfo config={config} />
            ) : (
              <div className="flex flex-col gap-1 text-[17px] leading-6">
                <p className="break-words font-semibold">{atHome ? joinAddress(street, hint) : `Punto de entrega: ${place}`}</p>
                {zone && <p className="text-pdp-text-2">{zone.name}</p>}
                {when && <p>{when}</p>}
              </div>
            )}
            <p className="break-words border-t border-pdp-border pt-3 text-[17px] leading-6">
              {name.trim()} · {phone.trim()}
            </p>
            <div className="flex flex-wrap gap-x-5">
              {choosesDelivery && (
                <Link href={ORDER_STEP_HREF.entrega} className={CHANGE}>
                  Cambiar entrega
                </Link>
              )}
              <Link href={ORDER_STEP_HREF.datos} className={CHANGE}>
                Cambiar mis datos
              </Link>
            </div>
          </section>

          <section aria-label="Resumen" className={cn(PANEL, "gap-3.5")}>
            <ItemThumbs items={items} />
            <PointsStrip points={points} loginHref="/cuenta/entrar?volver=pedir" onToggle={togglePoints} />
            <PointsError points={points} />
            {replacedNotice}
            <dl className="flex flex-col gap-1.5 text-lg tabular-nums">
              <div className="flex justify-between gap-3.5">
                <dt>Productos</dt>
                <dd>{formatStorePrice(subtotal)}</dd>
              </div>
              {couponCode && (
                <div className="flex justify-between gap-3.5 text-pdp-ok" data-testid="resumen-descuento">
                  <dt className="min-w-0">Descuento{coupon && ` · ${coupon.label}`}</dt>
                  <dd className="font-bold">{coupon ? `−${formatStorePrice(discount)}` : "Calculando…"}</dd>
                </div>
              )}
              {!couponCode && usingPoints && (
                <div className="flex justify-between gap-3.5 text-pdp-ok" data-testid="resumen-descuento">
                  <dt>Tus puntos</dt>
                  <dd className="font-bold">{points.pending ? "Calculando…" : `−${formatStorePrice(discount)}`}</dd>
                </div>
              )}
              {delivering && (
                <div className="flex justify-between gap-3.5">
                  <dt>Envío</dt>
                  <dd className="font-bold">{shipping === null ? "Según tu zona" : shipping === 0 ? "Gratis" : formatStorePrice(shipping)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3.5 border-t border-pdp-border pt-2 font-bold" data-testid="pedir-total">
                <dt>{shipping === null ? "Total sin envío" : "Total"}</dt>
                <dd className="text-[30px] leading-[34px]">
                  <PointsTotal>{formatStorePrice(total)}</PointsTotal>
                </dd>
              </div>
            </dl>
            {missingForFree > 0 && (
              <p className="text-base text-pdp-text-2">Con {formatStorePrice(missingForFree)} más, tu envío es gratis.</p>
            )}
            <CouponSection
              signedIn={customer !== null}
              coupons={coupons}
              selected={couponCode}
              applied={coupon}
              error={couponError}
              onSelect={(code) => {
                setError(null);
                setCouponError(null);
                setReplaced(false);
                setCouponCode(code);
              }}
            />
          </section>

          {config.onlinePayment ? (
            <section aria-labelledby="pago-titulo" className={cn(PANEL, "gap-3.5")}>
              <h2 id="pago-titulo" className="text-[17px] font-semibold">
                ¿Cómo lo quieres pagar?
              </h2>
              <div role="radiogroup" aria-labelledby="pago-titulo" className="grid gap-2">
                <DeliveryOption
                  name="pago"
                  value="AL_RECIBIR"
                  checked={payment === "AL_RECIBIR"}
                  onChange={() => setPayment("AL_RECIBIR")}
                  title={sentenceCase(moment)}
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
              {payOnline && (
                <p className="text-base text-pdp-text-2">
                  Pagas en la página segura de Clip. Tienes {PAY_WINDOW_MINUTES} minutos; mientras, te apartamos tus piezas.
                </p>
              )}
            </section>
          ) : (
            <div className="flex items-center gap-3.5 rounded-pdp-panel bg-pdp-tint-3 px-[18px] py-3.5 text-base" data-testid="pedir-pago">
              <Banknote className="h-[30px] w-[30px] flex-shrink-0" strokeWidth={2} aria-hidden="true" />
              <p>
                <strong className="block text-[17px]">Pagas {moment}</strong>
                {config.paymentMethods.length > 0 && sentenceCase(paymentMethodsPhrase(config.paymentMethods))}
              </p>
            </div>
          )}

          <div>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base leading-[21px]">
              <input
                {...field("order-privacy")}
                type="checkbox"
                className="!h-7 !w-7 flex-shrink-0 scroll-mb-44"
                checked={privacyAccepted}
                onChange={(e) => {
                  setPrivacyAccepted(e.target.checked);
                  corrected("order-privacy");
                }}
              />
              <span>
                Acepto el{" "}
                <Link href="/privacidad" target="_blank" className="underline underline-offset-2">
                  aviso de privacidad
                </Link>{" "}
                y los{" "}
                <Link href="/terminos" target="_blank" className="underline underline-offset-2">
                  términos
                </Link>
              </span>
            </label>
            <PdpFieldError id="order-privacy-error" live={false}>{fieldErrors["order-privacy"]}</PdpFieldError>
          </div>

        </>
      )}

      {errorBox}
      {/* En el celular va fijo abajo; el espacio lo deja el pb-40 del formulario. */}
      <div className="flex flex-col gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:border-t max-md:border-pdp-border max-md:bg-pdp-bg max-md:px-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] max-md:pt-3">
        {step === "pago" ? (
          <button type="submit" className={cartPrimaryButton}>
            {payOnline ? "Ir a pagar" : "Hacer pedido"}
            {totalText && ` · ${totalText}`}
          </button>
        ) : (
          <>
            <p className="flex items-baseline justify-between text-base" data-testid="pedir-avance">
              <span>{shipping === null ? "Total sin envío" : "Total"}</span>
              <b className="text-xl tabular-nums">{couponPending ? "…" : formatStorePrice(total)}</b>
            </p>
            <button type="submit" data-continuar="" className={cartPrimaryButton}>
              Continuar
            </button>
          </>
        )}
      </div>
    </form>
  );
}

// Dónde y a qué hora se recoge.
function PickupInfo({ config }: { config: StoreCheckoutConfig }) {
  return (
    <div className="flex flex-col gap-1 text-[17px] leading-6">
      <p>
        Recoges en tienda
        {config.storeAddress && (
          <>
            :{" "}
            <a href={mapsUrl(config.storeAddress)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              {displayAddress(config.storeAddress)}
            </a>
          </>
        )}
      </p>
      {config.storeHours && <p className="text-pdp-text-2">Horario: {config.storeHours}</p>}
    </div>
  );
}

const CHANGE = "inline-flex min-h-11 items-center text-base font-semibold underline underline-offset-4";
const PANEL = "flex flex-col rounded-pdp-panel bg-pdp-surface p-5";
const LABEL = "text-[17px] font-semibold";
// scroll-mb: al enfocarlo no queda debajo del botón fijo del celular.
const INPUT = cn(pdpInput, "h-[58px] scroll-mb-44 border-2 text-[19px] font-medium");
const FOLD =
  "inline-flex min-h-11 cursor-pointer list-none items-center text-base font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden";

function ItemThumbs({ items }: { items: CartItem[] }) {
  return (
    <ul aria-label="Productos de tu pedido" className="flex flex-wrap gap-2.5">
      {items.map(({ line, variant }) => (
        <li key={variant.id} className={cn("relative flex h-[66px] w-[66px] items-center justify-center rounded-2xl [&>img]:rounded-2xl", tintClass(variant.tint))}>
          <span className="sr-only">
            {line.quantity} × {variant.productName}
            {hasVariantName(variant.variantName) && ` · ${variant.variantName}`}
          </span>
          {variant.imageUrl ? (
            <ProductPhoto url={variant.imageUrl} cutout={variant.cutoutUrl} width={66} height={66} pad="p-1.5" />
          ) : (
            <PawPrint className="h-7 w-7 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
          )}
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 h-6 min-w-6 rounded-full bg-pdp-ink px-1.5 text-center text-sm font-semibold leading-6 text-pdp-surface"
          >
            {line.quantity}
          </span>
        </li>
      ))}
    </ul>
  );
}

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const cleanCode = (text: string) => text.trim().toUpperCase().replace(/\s+/g, "").slice(0, 40);

export type StoreCoupon = { code: string; label: string; expiresAt: string | null };
type AppliedCoupon = { code: string; label: string; discount: number };

async function quoteCoupon(code: string, items: { variantId: string; quantity: number }[]): Promise<AppliedCoupon | { error: string }> {
  try {
    const res = await fetch("/api/tienda/cupon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, items }),
    });
    const data = await readDiscountReply<{ ok: boolean; error?: string } & AppliedCoupon>(res);
    if (!data) return { error: DISCOUNT_UNAVAILABLE };
    if (data.ok) return { code: data.code, label: data.label, discount: data.discount };
    return { error: data.error ?? "No se pudo calcular tu descuento." };
  } catch {
    return { error: "No hay conexión y no pudimos calcular tu descuento." };
  }
}

// "Tengo un cupón", plegado; abierto si ya trae uno. Con sesión, sus cupones (se elige uno); sin sesión, el
// enlace para entrar y volver aquí (el carrito vive en el navegador). Los
// códigos generales se escriben, con o sin sesión.
function CouponSection({
  signedIn,
  coupons,
  selected,
  applied,
  error,
  onSelect,
}: {
  signedIn: boolean;
  coupons: StoreCoupon[];
  selected: string | null;
  applied: AppliedCoupon | null;
  error: string | null;
  onSelect: (code: string | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (selected !== null || error) setOpen(true);
  }, [selected, error]);
  const ownSelected = coupons.some((c) => c.code === selected);
  // Un código general aplicado (no es uno de sus cupones).
  const generalCode = selected !== null && !ownSelected ? selected : null;
  function applyTyped() {
    const code = cleanCode(typed);
    if (!code) return;
    onSelect(code);
    setTyped("");
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="tus-descuentos">
      <summary id="descuentos-titulo" className={FOLD}>
        Tengo un cupón
      </summary>
      <div className="flex flex-col gap-3 pt-1">
      {!signedIn ? (
        <Link href="/cuenta/entrar?volver=pedir" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">
          Entra a tu cuenta para usar tus descuentos
        </Link>
      ) : coupons.length === 0 ? (
        <p className="text-sm text-pdp-text-2">Por ahora no tienes cupones para usar aquí.</p>
      ) : (
        <div role="radiogroup" aria-labelledby="descuentos-titulo" className="grid gap-2">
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
          <DeliveryOption
            name="cupon"
            value=""
            checked={selected === null}
            onChange={() => onSelect(null)}
            title="Sin cupón"
            detail="Guardar mis cupones"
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
          ? `Te descontamos ${formatCurrency(applied.discount)}.`
          : selected
            ? "Calculando tu descuento…"
            : null}
      </p>
      {error && <PdpAlert>{error}</PdpAlert>}
      </div>
    </details>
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
