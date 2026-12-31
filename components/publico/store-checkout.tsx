"use client";

import { LoyaltyStrip, type LoyaltyStripData } from "./loyalty-strip";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Banknote, CalendarDays, ChevronLeft, CreditCard, HandCoins, MapPin, PawPrint, ShoppingBag, Store, Ticket, TicketPercent, Truck } from "lucide-react";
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
import { addressRoom, joinAddress, splitAddress } from "@/lib/delivery-address";
import { cn, formatCurrency, formatStorePrice } from "@/lib/utils";
import { displayAddress, mapsUrl, paymentMethodsPhrase } from "@/lib/store-text";
import { tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { CartEmpty, CartLines, cartPrimaryButton, hasVariantName, ShippingBar, UndoRemove } from "./cart-parts";
import { CartSuggestion } from "./complement-row";
import { CART_HREF, CartTotal, ORDER_HREF, PointsError } from "./store-cart-panel";
import { PointsStrip, PointsTotal, setStorePoints, useCartPoints, useStorePoints } from "./points-strip";
import { useCartItems, type CartItem } from "./use-cart-items";
import { trackStoreEvent } from "./store-analytics";
import { readPendingPayment, savePendingPayment } from "./pending-payment";
import { celebrateOrder } from "./order-celebration";
import { DeliveryOption } from "./delivery-option";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import { cartShipping, deliveryFeeFor } from "@/lib/delivery-zones-shared";
import { StoreCrumbs } from "./store-crumbs";
import { PdpAlert, PdpFieldError, PdpLabel, pdpInput } from "./pdp-field";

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

// Carrito y, al tocar "Pedir", una sola página con los datos y el resumen. Precios y existencias se consultan al abrir
// (y el servidor los vuelve a validar al pedir, lib/online-store.ts).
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
  // El carrito es /tienda/carrito; los datos del pedido, la misma página con
  // ?pedir=1 (así "atrás" regresa al carrito y no se pierde lo escrito).
  const ordering = useSearchParams().has("pedir");

  const [fulfillment, setFulfillment] = useState<"RECOGER" | "ENVIO">(config.pickupEnabled ? "RECOGER" : "ENVIO");
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  // "Calle, número y colonia" y "¿Cómo llegamos?": se guardan juntas
  // (lib/delivery-address.ts).
  const [street, setStreet] = useState(() => splitAddress(customer?.address).street);
  const [hint, setHint] = useState(() => splitAddress(customer?.address).hint);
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

  // Al cambiar de paso: arriba de la página y el foco en el título.
  const view = ordering ? "pedir" : "carrito";
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    window.scrollTo(0, 0);
    stepHeadingRef.current?.focus();
  }, [view]);

  // El carrito se rehidrata en StoreNav; aquí se espera a que termine. Con
  // ?recuperar=<token> (recordatorio de carrito sin terminar,
  // lib/saved-carts.ts) se agregan antes las piezas guardadas; con
  // ?cupon=<código> el cupón queda puesto.
  useEffect(() => {
    let cancelled = false;
    const done = async () => {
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
        window.history.replaceState(null, "", params.has("pedir") ? ORDER_HREF : CART_HREF);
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

  const zone = config.zones.find((z) => z.id === zoneId) ?? null;
  const zoneDates = fulfillment === "ENVIO" ? (zone?.dates ?? []) : [];
  // Con un solo día posible no hay nada que elegir.
  const chosenDate = zoneDates.length === 1 ? zoneDates[0] : zoneDates.includes(deliveryDate) ? deliveryDate : "";
  // null: con envío y sin zona elegida todavía.
  const shipping =
    fulfillment === "ENVIO" ? (zone ? deliveryFeeFor(subtotal, zone.fee, zone.freeFrom) : null) : 0;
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
    // S2: todos los campos a la vez (mismas reglas que lib/online-store.ts).
    const errors = collectErrors({
      "order-zone": fulfillment === "ENVIO" && !zone ? "Elige tu zona de entrega." : null,
      "order-date": zoneDates.length > 0 && !chosenDate ? "Elige qué día quieres recibir tu pedido." : null,
      "order-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Tu teléfono es obligatorio." }),
      "order-name": requiredProblem(name, "Tu nombre es obligatorio."),
      "order-address": fulfillment === "ENVIO" ? requiredProblem(street, "La dirección de entrega es obligatoria.") : null,
      "order-privacy": privacyAccepted ? null : "Acéptalos para pedir.",
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, ["order-zone", "order-date", "order-phone", "order-name", "order-address", "order-privacy"]);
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
            address: fulfillment === "ENVIO" ? joinAddress(street, hint) : undefined,
            deliveryZoneId: fulfillment === "ENVIO" ? zone?.id : undefined,
            deliveryDate: chosenDate || undefined,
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
        setPlaced(true);
        window.location.assign(data.paymentUrl);
        return;
      }
      if (data?.ok && data.publicToken) {
        trackStoreEvent("PEDIDO", { orderToken: data.publicToken });
        celebrateOrder(data.publicToken);
        setPlaced(true);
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
  const showDelivery = config.pickupEnabled || config.zones.length > 1 || zoneDates.length > 0;
  const freeFrom = zone?.freeFrom ?? null;
  const missingForFree =
    fulfillment === "ENVIO" && zone && zone.fee > 0 && freeFrom !== null && subtotal < freeFrom ? freeFrom - subtotal : 0;
  // Sin zona o con el descuento a medias, el botón no dice un total que cambia.
  const totalText = shipping === null || couponPending ? null : formatStorePrice(total);
  const moment = fulfillment === "RECOGER" ? "al recoger" : "al recibir";

  return (
    <form
      data-vista="carrito"
      onSubmit={handleSubmit}
      onBlur={backupCart}
      noValidate
      className="-mx-1 flex flex-col gap-4 pb-32 pt-3 md:mx-auto md:max-w-[1040px] md:pb-10"
    >
      <div className="flex items-center gap-3">
        <Link
          href={CART_HREF}
          aria-label="Volver a tu carrito"
          className="inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
        >
          <ChevronLeft className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
        </Link>
        <h1
          ref={stepHeadingRef}
          tabIndex={-1}
          className="text-[28px] font-bold leading-8 tracking-[-0.5px] outline-none md:text-[44px] md:leading-[46px] md:tracking-[-1px]"
        >
          {config.pickupEnabled ? "Tu pedido" : "¿A dónde lo llevamos?"}
        </h1>
      </div>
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

      <div className="grid items-start gap-4 md:grid-cols-2 md:gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          {showDelivery && (
            <section aria-labelledby="entrega-titulo" className={cn(PANEL, "gap-3.5")}>
              <h2 id="entrega-titulo" className="text-[17px] font-semibold">
                {config.pickupEnabled ? "¿Cómo lo quieres recibir?" : "Tu entrega"}
              </h2>
              {config.pickupEnabled && config.deliveryEnabled && (
                <div role="radiogroup" aria-labelledby="entrega-titulo" className="grid gap-2">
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
              )}
              {fulfillment === "RECOGER" && (!config.deliveryEnabled || config.storeAddress || config.storeHours) && (
                <div className="flex flex-col gap-1 text-base text-pdp-text-2">
                  <p>
                    Recoges en tienda
                    {config.storeAddress && (
                      <>
                        :{" "}
                        <a
                          href={mapsUrl(config.storeAddress)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-pdp-ink underline underline-offset-2"
                        >
                          {displayAddress(config.storeAddress)}
                        </a>
                      </>
                    )}
                  </p>
                  {config.storeHours && <p>Horario: {config.storeHours}</p>}
                </div>
              )}
              {fulfillment === "ENVIO" && config.zones.length > 1 && (
                <div className="flex flex-col gap-2">
                  <p id="zona-titulo" className="text-[17px] font-semibold">
                    Tu zona
                  </p>
                  <div {...field("order-zone")} role="radiogroup" aria-labelledby="zona-titulo" tabIndex={-1} className="grid gap-2 outline-none">
                    {config.zones.map((z) => (
                      <DeliveryOption
                        key={z.id}
                        name="zona"
                        value={z.id}
                        checked={zoneId === z.id}
                        onChange={(id) => {
                          setZoneId(id);
                          corrected("order-zone");
                        }}
                        title={z.name}
                        detail={`${z.area ? `${z.area} · ` : ""}Envío ${formatStorePrice(z.fee)}`}
                        Icon={MapPin}
                      />
                    ))}
                  </div>
                  <PdpFieldError id="order-zone-error" live={false}>{fieldErrors["order-zone"]}</PdpFieldError>
                </div>
              )}
              {zoneDates.length === 1 && <p className="text-lg font-semibold">Llega el {formatDeliveryDate(chosenDate, config.today)}</p>}
              {zoneDates.length > 1 && (
                <div className="flex flex-col gap-2">
                  <p id="fecha-titulo" className="text-[17px] font-semibold">
                    ¿Qué día te lo llevamos?
                  </p>
                  <div
                    {...field("order-date")}
                    role="radiogroup"
                    aria-labelledby="fecha-titulo"
                    tabIndex={-1}
                    className="grid grid-cols-2 gap-2 outline-none"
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
                            corrected("order-date");
                          }}
                          title={sentenceCase(first)}
                          detail={rest}
                          Icon={CalendarDays}
                        />
                      );
                    })}
                  </div>
                  <PdpFieldError id="order-date-error" live={false}>{fieldErrors["order-date"]}</PdpFieldError>
                </div>
              )}
            </section>
          )}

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
            {fulfillment === "ENVIO" && (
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
        </div>

        <div className="flex min-w-0 flex-col gap-4">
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
              {fulfillment === "ENVIO" && (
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
                className="!h-7 !w-7 flex-shrink-0 scroll-mb-36"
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

          {errorBox}
          {/* En el celular va fijo abajo; el espacio lo deja el pb-32 del formulario. */}
          <div className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:border-t max-md:border-pdp-border max-md:bg-pdp-bg max-md:px-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] max-md:pt-3">
            <button type="submit" className={cartPrimaryButton}>
              {payOnline ? "Ir a pagar" : "Hacer pedido"}
              {totalText && ` · ${totalText}`}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

const PANEL = "flex flex-col rounded-pdp-panel bg-pdp-surface p-5";
const LABEL = "text-[17px] font-semibold";
// scroll-mb: al enfocarlo no queda debajo del botón fijo del celular.
const INPUT = cn(pdpInput, "h-[58px] scroll-mb-36 border-2 text-[19px] font-medium");
const FOLD =
  "inline-flex min-h-11 cursor-pointer list-none items-center text-base font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden";

function ItemThumbs({ items }: { items: CartItem[] }) {
  return (
    <ul aria-label="Productos de tu pedido" className="flex flex-wrap gap-2.5">
      {items.map(({ line, variant }) => (
        <li key={variant.id} className={cn("relative flex h-[66px] w-[66px] items-center justify-center rounded-2xl", tintClass(variant.tint))}>
          <span className="sr-only">
            {line.quantity} × {variant.productName}
            {hasVariantName(variant.variantName) && ` · ${variant.variantName}`}
          </span>
          {variant.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={variant.imageUrl} alt="" width={66} height={66} className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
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
    const data = (await res.json()) as { ok: boolean; error?: string } & AppliedCoupon;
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
