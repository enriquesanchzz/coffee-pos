"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, PawPrint, Plus, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/components/ui/field-error";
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
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatCurrency } from "@/lib/utils";
import { displayAddress, mapsUrl, onlyLeftLabel } from "@/lib/store-text";
import { useStoreCart } from "./store-cart";

type VariantInfo = {
  id: string;
  productId: string;
  productName: string;
  variantName: string;
  imageUrl: string | null;
  price: number;
  available: number;
};

export type StoreCheckoutConfig = {
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number;
  freeDeliveryFrom: number | null;
  deliveryArea: string | null;
  storeAddress: string | null;
  storeHours: string | null;
};

// Carrito + datos del pedido. Precios y existencias se consultan al abrir
// (y el servidor los vuelve a validar al pedir, lib/online-store.ts).
export function StoreCheckout({ config }: { config: StoreCheckoutConfig }) {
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

  const [fulfillment, setFulfillment] = useState<"RECOGER" | "ENVIO">(config.pickupEnabled ? "RECOGER" : "ENVIO");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  // El carrito se rehidrata en StoreNav; aquí se espera a que termine.
  useEffect(() => {
    const done = () => setHydrated(true);
    if (useStoreCart.persist.hasHydrated()) done();
    return useStoreCart.persist.onFinishHydration(done);
  }, []);

  const idsKey = lines.map((l) => l.variantId).sort().join(",");
  useEffect(() => {
    if (!hydrated) return;
    if (!idsKey) {
      setInfo(new Map());
      return;
    }
    let cancelled = false;
    fetch(`/api/tienda/carrito?ids=${encodeURIComponent(idsKey)}`)
      .then((r) => r.json())
      .then((data: { variants: VariantInfo[] }) => {
        if (cancelled) return;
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
  }, [hydrated, idsKey]);

  if (!hydrated || (info === null && !loadError)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Cargando tu carrito…</p>;
  }
  if (loadError) {
    return <Alert variant="error">No pudimos cargar tu carrito. Revisa tu conexión y recarga la página.</Alert>;
  }

  const items = lines
    .map((l) => ({ line: l, variant: info!.get(l.variantId) }))
    .filter((i): i is { line: typeof i.line; variant: VariantInfo } => !!i.variant);
  const subtotal = items.reduce((sum, i) => sum + i.variant.price * i.line.quantity, 0);
  const shipping =
    fulfillment === "ENVIO"
      ? config.freeDeliveryFrom !== null && subtotal >= config.freeDeliveryFrom
        ? 0
        : config.deliveryFee
      : 0;
  const overStock = items.some((i) => i.line.quantity > i.variant.available);

  if (lines.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">Tu carrito está vacío.</p>
        <Link href="/tienda" className={buttonVariants({ className: "h-12" })}>
          Ver la tienda
        </Link>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // S2: todos los campos a la vez (mismas reglas que lib/online-store.ts).
    const errors = collectErrors({
      "order-name": requiredProblem(name, "Tu nombre es obligatorio."),
      "order-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Tu teléfono es obligatorio." }),
      "order-address": fulfillment === "ENVIO" ? requiredProblem(address, "La dirección de entrega es obligatoria.") : null,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError(errorSummary(errors));
      focusFirstError(errors, ["order-name", "order-phone", "order-address"]);
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/tienda/pedido", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity })),
          fulfillment,
          name,
          phone,
          address: fulfillment === "ENVIO" ? address : undefined,
          notes,
          privacyAccepted,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok: boolean; publicToken?: string; error?: string } | null;
      if (data?.ok && data.publicToken) {
        clear();
        router.push(`/tienda/pedido/${data.publicToken}`);
        return;
      }
      setError(data?.error ?? "No se pudo enviar tu pedido. Intenta de nuevo.");
    } catch {
      setError("No hay conexión. Revisa tu internet e intenta de nuevo.");
    }
    setSending(false);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_minmax(0,24rem)]">
      <section aria-labelledby="carrito-titulo" className="flex flex-col gap-3">
        <h1 id="carrito-titulo" className="text-xl font-semibold">
          Tu carrito
        </h1>
        {removedCount > 0 && (
          <Alert variant="warning">
            {removedCount === 1 ? "Un producto ya no está disponible y se quitó" : `${removedCount} productos ya no están disponibles y se quitaron`}{" "}
            de tu carrito.
          </Alert>
        )}
        <ul className="flex flex-col gap-3">
          {items.map(({ line, variant }) => {
            const over = line.quantity > variant.available;
            return (
              <li key={variant.id} className="flex gap-3 rounded-2xl border border-border bg-background p-3">
                <div className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-xl bg-muted">
                  {variant.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={variant.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <PawPrint className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/tienda/producto/${variant.productId}`} className="text-sm font-medium hover:underline">
                        {variant.productName}
                      </Link>
                      <p className="text-xs text-muted-foreground">{variant.variantName}</p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums">{formatCurrency(variant.price * line.quantity)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-xl border border-border" role="group" aria-label={`Cantidad de ${variant.productName}`}>
                      <button
                        type="button"
                        aria-label="Menos"
                        className="inline-flex h-11 w-11 items-center justify-center"
                        onClick={() => setQuantity(variant.id, line.quantity - 1)}
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-6 text-center text-sm tabular-nums">{line.quantity}</span>
                      <button
                        type="button"
                        aria-label="Más"
                        className="inline-flex h-11 w-11 items-center justify-center disabled:opacity-40"
                        disabled={line.quantity >= variant.available}
                        onClick={() => setQuantity(variant.id, line.quantity + 1)}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="inline-flex h-11 items-center gap-1 px-2 text-sm text-muted-foreground hover:text-foreground"
                      onClick={() => remove(variant.id)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Quitar
                    </button>
                  </div>
                  {over && (
                    <p className="text-xs font-medium text-destructive">
                      {variant.available === 0 ? "Se agotó: quítalo para continuar." : onlyLeftLabel(variant.available)}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 self-start rounded-2xl border border-border bg-background p-5">
        <h2 className="text-lg font-semibold">Tu pedido</h2>
        {config.pickupEnabled && config.deliveryEnabled && (
          <SegmentedControl
            label="¿Cómo lo recibes?"
            options={[
              { value: "RECOGER", label: "Recoger en tienda" },
              { value: "ENVIO", label: "Envío a domicilio" },
            ]}
            value={fulfillment}
            onChange={setFulfillment}
          />
        )}
        {fulfillment === "RECOGER" ? (
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            <p>
              Recoges en tienda
              {config.storeAddress ? (
                <>
                  :{" "}
                  <a href={mapsUrl(config.storeAddress)} target="_blank" rel="noopener noreferrer" className="underline">
                    {displayAddress(config.storeAddress)}
                  </a>
                </>
              ) : null}
              . Te avisamos por WhatsApp cuando esté listo.
            </p>
            {config.storeHours && <p>Horario: {config.storeHours}</p>}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {config.deliveryArea ? `Entregamos en: ${config.deliveryArea}.` : "Te lo llevamos a domicilio."}
          </p>
        )}

        <div className="flex flex-col gap-1">
          <Label htmlFor="order-name">Tu nombre</Label>
          <Input
            id="order-name"
            autoComplete="name"
            maxLength={80}
            value={name}
            {...invalidProps("order-name", fieldErrors)}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((f) => withoutError(f, "order-name"));
            }}
            className="h-12 text-base"
          />
          <FieldError id="order-name-error" live={false}>{fieldErrors["order-name"]}</FieldError>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="order-phone">Teléfono (WhatsApp)</Label>
          <Input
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
            className="h-12 text-base"
          />
          <FieldError id="order-phone-error" live={false}>{fieldErrors["order-phone"]}</FieldError>
        </div>
        {fulfillment === "ENVIO" && (
          <div className="flex flex-col gap-1">
            <Label htmlFor="order-address">Dirección de entrega</Label>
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
              className="rounded-md border border-input bg-background px-3 py-2 text-base aria-[invalid=true]:border-destructive"
            />
            <FieldError id="order-address-error" live={false}>{fieldErrors["order-address"]}</FieldError>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="order-notes">Notas (opcional)</Label>
          <Input id="order-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className="h-12 text-base" />
        </div>

        <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
          <label htmlFor="order-website">No llenar</label>
          <input id="order-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <dl className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between">
            <dt>Productos</dt>
            <dd className="tabular-nums">{formatCurrency(subtotal)}</dd>
          </div>
          {fulfillment === "ENVIO" && (
            <div className="flex justify-between">
              <dt>Envío</dt>
              <dd className="tabular-nums">{shipping === 0 ? "Gratis" : formatCurrency(shipping)}</dd>
            </div>
          )}
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatCurrency(subtotal + shipping)}</dd>
          </div>
          {fulfillment === "ENVIO" && shipping > 0 && config.freeDeliveryFrom !== null && (
            <p className="text-xs text-muted-foreground">Envío gratis desde {formatCurrency(config.freeDeliveryFrom)}.</p>
          )}
          <p className="text-xs text-muted-foreground">
            Pagas {fulfillment === "RECOGER" ? "al recoger" : "al recibir"}: efectivo, tarjeta o transferencia.
          </p>
        </dl>

        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 flex-shrink-0"
            checked={privacyAccepted}
            onChange={(e) => setPrivacyAccepted(e.target.checked)}
          />
          <span>
            Leí y acepto el{" "}
            <Link href="/privacidad" target="_blank" className="underline">
              aviso de privacidad
            </Link>{" "}
            y los{" "}
            <Link href="/terminos" target="_blank" className="underline">
              términos y cambios
            </Link>
            .
          </span>
        </label>

        {error && (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert variant="error">{error}</Alert>
          </div>
        )}
        <Button type="submit" className="h-12 w-full text-base" disabled={sending || !privacyAccepted || overStock || items.length === 0}>
          {sending ? "Enviando…" : "Hacer pedido"}
        </Button>
      </form>
    </div>
  );
}
