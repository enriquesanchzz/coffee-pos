"use client";

import Link from "next/link";
import { Truck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "@/components/ui/image-upload";
import {
  updateOnlineStoreSettings as updateOnlineStoreSettingsAction,
  updatePublicSiteSettings as updatePublicSiteSettingsAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import { DEFAULT_PUBLIC_SITE_NAME, PAYMENT_METHOD_LABELS, type BusinessSettings } from "@/lib/settings-shared";
import { openingHours } from "@/lib/store-text";
import type { BusinessUnit, PaymentMethod } from "@prisma/client";

const PUBLIC_UNITS: { value: BusinessUnit; label: string }[] = [
  { value: "CAFE", label: "Cafetería" },
  { value: "PET_SHOP", label: "Pet Shop" },
];

// Lunes primero, como se lee en el horario ("Lunes a sábado").
const WEEK = [
  { day: 1, short: "L", name: "lunes" },
  { day: 2, short: "M", name: "martes" },
  { day: 3, short: "M", name: "miércoles" },
  { day: 4, short: "J", name: "jueves" },
  { day: 5, short: "V", name: "viernes" },
  { day: 6, short: "S", name: "sábado" },
  { day: 0, short: "D", name: "domingo" },
];
const STORE_PAYMENTS: PaymentMethod[] = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"];
import { SettingsCard, useSyncedState } from "./settings-card";
import { SOCIAL_NETWORKS, type SocialKey } from "@/lib/social-links";
import { launchInputs } from "@/lib/store-launch";

const updatePublicSiteSettings = withActionErrors(updatePublicSiteSettingsAction);
const updateOnlineStoreSettings = withActionErrors(updateOnlineStoreSettingsAction);

export function PublicSiteForm({ initial, siteUrl }: { initial: BusinessSettings; siteUrl: string | null }) {
  const [name, setName] = useSyncedState(initial.publicSiteName);
  const [logoUrl, setLogoUrl] = useSyncedState(initial.publicLogoUrl ?? "");
  const [signupEnabled, setSignupEnabled] = useSyncedState(initial.webSignupEnabled);
  const [units, setUnits] = useSyncedState<BusinessUnit[]>(initial.publicBusinessUnits);
  const [fullAddress, setFullAddress] = useSyncedState(initial.publicFullAddress ?? "");
  const [showAddress, setShowAddress] = useSyncedState(initial.publicShowAddress);
  const [email, setEmail] = useSyncedState(initial.publicEmail ?? "");
  const [social, setSocial] = useSyncedState<Record<SocialKey, string>>({
    publicInstagram: initial.publicInstagram ?? "",
    publicFacebook: initial.publicFacebook ?? "",
    publicTiktok: initial.publicTiktok ?? "",
  });
  const [hours, setHours] = useSyncedState(initial.publicHours ?? "");
  const [city, setCity] = useSyncedState(initial.publicCity ?? "");
  const [days, setDays] = useSyncedState<number[]>(initial.publicHoursDays);
  const [open, setOpen] = useSyncedState(initial.publicHoursOpen ?? "");
  const [close, setClose] = useSyncedState(initial.publicHoursClose ?? "");
  const preview = openingHours({ publicHoursDays: days, publicHoursOpen: open || null, publicHoursClose: close || null, publicHours: hours.trim() || null });

  return (
    <SettingsCard
      title="Sitio para clientes"
      description={
        <>
          Lo que ven los clientes en el registro en línea y en su tarjeta de lealtad
          {siteUrl ? (
            <>
              {" "}
              (
              <a href={`${siteUrl}/registro`} target="_blank" rel="noopener noreferrer" className="underline">
                {siteUrl.replace(/^https?:\/\//, "")}/registro
              </a>
              )
            </>
          ) : null}
          .
        </>
      }
      onSave={() =>
        updatePublicSiteSettings({
          publicSiteName: name,
          publicLogoUrl: logoUrl,
          publicFullAddress: fullAddress,
          publicShowAddress: showAddress,
          publicEmail: email,
          ...social,
          publicHours: hours,
          publicCity: city,
          publicHoursDays: days,
          publicHoursOpen: open,
          publicHoursClose: close,
          webSignupEnabled: signupEnabled,
          publicBusinessUnits: units,
        })
      }
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="public-site-name">Nombre</Label>
        <Input
          id="public-site-name"
          maxLength={60}
          placeholder={DEFAULT_PUBLIC_SITE_NAME}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <ImageUpload
        id="public-site-logo"
        label="Logo (opcional)"
        value={logoUrl}
        onChange={setLogoUrl}
        fit="contain"
        hint="Sale arriba del registro y de la tarjeta. Mejor con fondo transparente."
      />
      <div className="flex flex-col gap-1">
        <Label htmlFor="public-full-address">Domicilio completo</Label>
        <Input
          id="public-full-address"
          maxLength={200}
          autoComplete="off"
          placeholder="Calle y número, colonia, CP, municipio y estado"
          value={fullAddress}
          onChange={(e) => setFullAddress(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Sale en el aviso de privacidad, los términos, el pie de la tienda y en &quot;recoger en tienda&quot; (con
          link al mapa).
        </p>
        <label className="mt-1 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} />
          <span>
            <span className="font-medium">Mostrar el domicilio en el sitio</span>
            <span className="block text-muted-foreground">
              Desmárcalo si por ahora solo venden en línea: el pie de la tienda deja de mostrarlo. El aviso de
              privacidad y los términos lo siguen mostrando, porque la ley pide el domicilio del responsable.
            </span>
          </span>
        </label>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="public-city">Ciudad</Label>
        <Input
          id="public-city"
          maxLength={80}
          autoComplete="off"
          placeholder="ej. Ciudad, Estado"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Se agrega al domicilio en el pie de la tienda si no la trae.</p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Horario</legend>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Días que abre">
          {WEEK.map((d) => {
            const on = days.includes(d.day);
            return (
              <button
                key={d.day}
                type="button"
                aria-pressed={on}
                aria-label={d.name}
                onClick={() => setDays(on ? days.filter((x) => x !== d.day) : [...days, d.day])}
                className={
                  on
                    ? "h-10 w-10 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                    : "h-10 w-10 rounded-full border border-border text-sm hover:bg-muted"
                }
              >
                {d.short}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:max-w-xs">
          <div className="flex flex-col gap-1">
            <Label htmlFor="public-open">Abre</Label>
            <Input id="public-open" type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="public-close">Cierra</Label>
            <Input id="public-close" type="time" value={close} onChange={(e) => setClose(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {preview ? <>Así se ve en la tienda: <span className="font-medium text-foreground">{preview}</span></> : "Sin horario."}
        </p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="public-email">Correo de contacto</Label>
          <Input
            id="public-email"
            type="email"
            maxLength={120}
            autoComplete="off"
            placeholder="hola@patadeperro.club"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Para derechos ARCO y aclaraciones.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="public-hours">Horario en texto (opcional)</Label>
          <Input
            id="public-hours"
            maxLength={200}
            autoComplete="off"
            placeholder="Solo si no eliges días arriba"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Redes sociales (opcional)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          {SOCIAL_NETWORKS.map((n) => (
            <div key={n.key} className="flex flex-col gap-1">
              <Label htmlFor={`site-${n.key}`}>{n.label}</Label>
              <Input
                id={`site-${n.key}`}
                maxLength={200}
                autoComplete="off"
                autoCapitalize="none"
                placeholder="@usuario o link"
                value={social[n.key]}
                onChange={(e) => setSocial({ ...social, [n.key]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Salen en el pie de la tienda. La que dejes vacía no se muestra.</p>
      </fieldset>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={signupEnabled}
          onChange={(e) => setSignupEnabled(e.target.checked)}
        />
        <span>
          <span className="font-medium">Registro en línea abierto</span>
          <span className="block text-muted-foreground">
            Los clientes pueden darse de alta solos. Su cupón de bienvenida se activa cuando caja confirma su teléfono.
          </span>
        </span>
      </label>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Negocios visibles para los clientes</legend>
        <div className="flex flex-wrap gap-4">
          {PUBLIC_UNITS.map((u) => (
            <label key={u.value} className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                checked={units.includes(u.value)}
                onChange={(e) => setUnits(e.target.checked ? [...units, u.value] : units.filter((x) => x !== u.value))}
              />
              {u.label}
            </label>
          ))}
        </div>
        <p className="text-muted-foreground">
          Uno apagado (p. ej. la Cafetería antes de abrir) no aparece en la tarjeta de lealtad ni en el registro: ni sus
          puntos, ni sus niveles, ni sus cupones. El cupón de cumpleaños que sería suyo se da en el otro negocio. En caja no
          cambia nada.
        </p>
        {units.length === 0 && <p className="text-destructive">Deja al menos un negocio visible.</p>}
      </fieldset>
    </SettingsCard>
  );
}

export function OnlineStoreForm({ initial, siteUrl }: { initial: BusinessSettings; siteUrl: string | null }) {
  const [enabled, setEnabled] = useSyncedState(initial.onlineStoreEnabled);
  const [pickup, setPickup] = useSyncedState(initial.storePickupEnabled);
  const delivery = initial.storeDeliveryEnabled;
  const [payments, setPayments] = useSyncedState<PaymentMethod[]>(initial.storePaymentMethods);
  const [returnDays, setReturnDays] = useSyncedState(String(initial.storeReturnDays));
  const [giftMax, setGiftMax] = useSyncedState(initial.storeGiftMaxPrice === null ? "" : String(initial.storeGiftMaxPrice));
  const [loyaltyText, setLoyaltyText] = useSyncedState(initial.storeLoyaltyText ?? "");
  const launch = launchInputs(initial.storeLaunchAt);
  const [launchDate, setLaunchDate] = useSyncedState(launch.date);
  const [launchTime, setLaunchTime] = useSyncedState(launch.time);

  return (
    <SettingsCard
      title="Tienda en línea"
      description={
        <>
          Productos de Pet Shop de reventa con existencias
          {siteUrl ? (
            <>
              {" "}
              en{" "}
              <a href={`${siteUrl}/tienda`} target="_blank" rel="noopener noreferrer" className="underline">
                {siteUrl.replace(/^https?:\/\//, "")}/tienda
              </a>
            </>
          ) : null}
          . No se cobra en línea; los pedidos llegan a Pedidos en línea.
        </>
      }
      onSave={() =>
        updateOnlineStoreSettings({
          onlineStoreEnabled: enabled,
          storePickupEnabled: pickup,
          storePaymentMethods: payments,
          storeReturnDays: Number(returnDays || 0),
          storeGiftMaxPrice: giftMax.trim() === "" ? null : Number(giftMax),
          storeLoyaltyText: loyaltyText,
          storeLaunchDate: launchDate,
          storeLaunchTime: launchTime,
        })
      }
    >
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>
          <span className="font-medium">Tienda abierta</span>
          <span className="block text-muted-foreground">
            Cerrada, la tienda no se muestra y la portada lleva al registro. Para ocultar un producto, desmárcalo en
            Productos.
          </span>
        </span>
      </label>
      <fieldset className="flex flex-col gap-2 text-sm" data-testid="apertura-tienda">
        <legend className="mb-1 font-medium">Abre al público (opcional)</legend>
        <p className="text-muted-foreground">
          Hasta esa fecha, la portada muestra &ldquo;En construcción&rdquo; con una cuenta regresiva, el registro a la tarjeta y
          cómo funcionan los niveles. Nadie puede ver productos ni comprar. Al llegar la fecha, la tienda abre sola si
          &ldquo;Tienda abierta&rdquo; está marcada. Vacía = sin cuenta regresiva.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span>Fecha</span>
            <input
              type="date"
              className="h-10 rounded-md border border-input bg-background px-3"
              value={launchDate}
              onChange={(e) => setLaunchDate(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span>Hora</span>
            <input
              type="time"
              className="h-10 rounded-md border border-input bg-background px-3"
              value={launchTime}
              onChange={(e) => setLaunchTime(e.target.value)}
            />
          </label>
          {launchDate && (
            <button
              type="button"
              className="h-10 rounded-md border border-input px-3"
              onClick={() => {
                setLaunchDate("");
                setLaunchTime("");
              }}
            >
              Quitar fecha
            </button>
          )}
        </div>
        {initial.storeComingSoon && (
          <p className="font-medium" data-testid="apertura-estado">
            Ahora el público ve &ldquo;En construcción&rdquo;.
            {!initial.onlineStoreEnabled && " Marca “Tienda abierta” para que abra sola en la fecha; si no, después mostrará el registro."}
          </p>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Cómo se entregan los pedidos</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={pickup} onChange={(e) => setPickup(e.target.checked)} />
          <span>
            <span className="font-medium">Recoger en tienda</span>
            <span className="block text-muted-foreground">
              Apagado, el cliente ya no ve esta opción en el producto ni en el carrito.
            </span>
          </span>
        </label>
        <div className="flex items-start gap-2">
          <Truck className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            <span className="font-medium">Envío a domicilio: </span>
            {delivery ? (
              <span>
                {initial.deliveryZones.length === 1 ? "1 zona activa" : `${initial.deliveryZones.length} zonas activas`}
              </span>
            ) : (
              <span className="text-muted-foreground">apagado o sin zonas activas</span>
            )}
            <span className="block text-muted-foreground">
              Zonas, costos y envío gratis en{" "}
              <Link href="/configuracion/envios" className="underline">
                Envíos
              </Link>
              .
            </span>
          </span>
        </div>
        {enabled && !pickup && !delivery && (
          <p className="text-destructive">Deja al menos una forma de entrega para que la tienda pueda recibir pedidos.</p>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Formas de pago al recibir</legend>
        <div className="flex flex-wrap gap-4">
          {STORE_PAYMENTS.map((m) => (
            <label key={m} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={payments.includes(m)}
                onChange={(e) => setPayments(e.target.checked ? [...payments, m] : payments.filter((x) => x !== m))}
              />
              {PAYMENT_METHOD_LABELS[m]}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Salen en el carrito y en los términos.</p>
      </fieldset>
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <Label htmlFor="store-return-days">Días para cambios</Label>
        <Input
          id="store-return-days"
          type="number"
          inputMode="numeric"
          min="0"
          max="90"
          step="1"
          value={returnDays}
          onChange={(e) => setReturnDays(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Días naturales para cambiar un producto o reportar un defecto (términos).</p>
      </div>
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <Label htmlFor="store-gift-max">Colección “Regalos por menos de…” ($)</Label>
        <Input
          id="store-gift-max"
          type="number"
          inputMode="decimal"
          min="1"
          step="1"
          placeholder="Vacío = no se muestra"
          value={giftMax}
          onChange={(e) => setGiftMax(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Chip en la tienda con los productos que cuestan hasta ese precio. Las demás colecciones se arman en Ajustes →
          Colecciones.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="store-loyalty-text">Franja de lealtad (opcional)</Label>
        <Input
          id="store-loyalty-text"
          maxLength={80}
          placeholder="ej. Gana puntos en cada compra"
          value={loyaltyText}
          onChange={(e) => setLoyaltyText(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Sale bajo el buscador de la tienda y en el carrito, con &quot;Crea tu tarjeta →&quot; si el registro en línea está
          abierto. No se muestra a quien ya inició sesión. Vacío = sin franja. Este texto es fijo: las reglas y los premios de
          Clientes → Lealtad salen solos debajo de él en la portada.
        </p>
      </div>
    </SettingsCard>
  );
}
