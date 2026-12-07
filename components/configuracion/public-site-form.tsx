"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "@/components/ui/image-upload";
import { updatePublicSiteSettings as updatePublicSiteSettingsAction } from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import { DEFAULT_PUBLIC_SITE_NAME, type BusinessSettings } from "@/lib/settings-shared";
import { SettingsCard, useSyncedState } from "./settings-card";

const updatePublicSiteSettings = withActionErrors(updatePublicSiteSettingsAction);

export function PublicSiteForm({ initial, siteUrl }: { initial: BusinessSettings; siteUrl: string | null }) {
  const [name, setName] = useSyncedState(initial.publicSiteName);
  const [logoUrl, setLogoUrl] = useSyncedState(initial.publicLogoUrl ?? "");
  const [signupEnabled, setSignupEnabled] = useSyncedState(initial.webSignupEnabled);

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
      onSave={() => updatePublicSiteSettings({ publicSiteName: name, publicLogoUrl: logoUrl, webSignupEnabled: signupEnabled })}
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
