"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "@/components/ui/image-upload";
import {
  updateOnlineStoreSettings as updateOnlineStoreSettingsAction,
  updatePublicSiteSettings as updatePublicSiteSettingsAction,
} from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import { DEFAULT_PUBLIC_SITE_NAME, type BusinessSettings } from "@/lib/settings-shared";
import { SettingsCard, useSyncedState } from "./settings-card";

const updatePublicSiteSettings = withActionErrors(updatePublicSiteSettingsAction);
const updateOnlineStoreSettings = withActionErrors(updateOnlineStoreSettingsAction);

export function PublicSiteForm({ initial, siteUrl }: { initial: BusinessSettings; siteUrl: string | null }) {
  const [name, setName] = useSyncedState(initial.publicSiteName);
  const [logoUrl, setLogoUrl] = useSyncedState(initial.publicLogoUrl ?? "");
  const [signupEnabled, setSignupEnabled] = useSyncedState(initial.webSignupEnabled);
  const [fullAddress, setFullAddress] = useSyncedState(initial.publicFullAddress ?? "");
  const [email, setEmail] = useSyncedState(initial.publicEmail ?? "");
  const [hours, setHours] = useSyncedState(initial.publicHours ?? "");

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
          publicEmail: email,
          publicHours: hours,
          webSignupEnabled: signupEnabled,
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
      </div>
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
          <Label htmlFor="public-hours">Horario</Label>
          <Input
            id="public-hours"
            maxLength={200}
            autoComplete="off"
            placeholder="Lun a sáb 9:00–20:00"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </div>
      </div>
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
            Los clientes pueden darse de alta solos. Su cupón de bienvenida se activa cuando confirmas su teléfono
            en caja.
          </span>
        </span>
      </label>
    </SettingsCard>
  );
}

export function OnlineStoreForm({ initial, siteUrl }: { initial: BusinessSettings; siteUrl: string | null }) {
  const [enabled, setEnabled] = useSyncedState(initial.onlineStoreEnabled);
  const [pickup, setPickup] = useSyncedState(initial.storePickupEnabled);
  const [delivery, setDelivery] = useSyncedState(initial.storeDeliveryEnabled);
  const [fee, setFee] = useSyncedState(String(initial.storeDeliveryFee));
  const [freeFrom, setFreeFrom] = useSyncedState(initial.storeFreeDeliveryFrom === null ? "" : String(initial.storeFreeDeliveryFrom));
  const [area, setArea] = useSyncedState(initial.storeDeliveryArea ?? "");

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
          . Se paga al recoger o al entregar; los pedidos llegan a Pedidos en línea.
        </>
      }
      onSave={() =>
        updateOnlineStoreSettings({
          onlineStoreEnabled: enabled,
          storePickupEnabled: pickup,
          storeDeliveryEnabled: delivery,
          storeDeliveryFee: Number(fee || 0),
          storeFreeDeliveryFrom: freeFrom.trim() === "" ? null : Number(freeFrom),
          storeDeliveryArea: area,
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
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={delivery} onChange={(e) => setDelivery(e.target.checked)} />
          <span>
            <span className="font-medium">Envío local</span>
            <span className="block text-muted-foreground">Te lo llevamos a domicilio, con costo de envío.</span>
          </span>
        </label>
        {enabled && !pickup && !delivery && (
          <p className="text-destructive">Deja al menos una forma de entrega para que la tienda pueda recibir pedidos.</p>
        )}
      </fieldset>
      {delivery && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="store-delivery-fee">Costo de envío ($)</Label>
              <Input
                id="store-delivery-fee"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="store-free-from">Envío gratis desde ($, opcional)</Label>
              <Input
                id="store-free-from"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                placeholder="Sin envío gratis"
                value={freeFrom}
                onChange={(e) => setFreeFrom(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="store-area">Zona de entrega</Label>
            <Input
              id="store-area"
              maxLength={300}
              placeholder="ej. Centro, Providencia y colonias a 5 km"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Se muestra al elegir envío.</p>
          </div>
        </>
      )}
    </SettingsCard>
  );
}
