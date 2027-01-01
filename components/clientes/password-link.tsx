"use client";

import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { withActionErrors } from "@/lib/action-result";
import { publicOrigin, toWhatsAppNumber } from "@/lib/utils";
import { formatDate } from "@/lib/time";
import { createCustomerPasswordLink as createCustomerPasswordLinkAction } from "@/actions/customers";

const createCustomerPasswordLink = withActionErrors(createCustomerPasswordLinkAction);

// Cuenta de la tienda del cliente: si ya tiene contraseña y un link de un
// solo uso para crearla o cambiarla (ya era cliente de caja, o la olvidó).
export function PasswordLink({
  employeeId,
  customerId,
  phone,
  passwordSetAt,
}: {
  employeeId: string;
  customerId: string;
  phone: string | null;
  passwordSetAt: Date | null;
}) {
  const { publicSiteName } = useBusinessSettings();
  const [link, setLink] = useState<{ url: string; days: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const digits = phone ? toWhatsAppNumber(phone) : null;

  const message = link
    ? `¡Hola! Para entrar a tu cuenta de ${publicSiteName} desde cualquier celular, crea tu contraseña aquí: ${link.url} (el link sirve una vez y vence en ${link.days} días).`
    : "";

  return (
    <div className="flex flex-col gap-2 text-base">
      <p className="text-muted-foreground">
        Cuenta en línea:{" "}
        {passwordSetAt ? `con contraseña desde ${formatDate(passwordSetAt)}` : "sin contraseña (no puede entrar desde otro celular)"}
      </p>
      {!phone ? (
        <span className="text-sm text-muted-foreground">Captura un teléfono de 10 dígitos para que pueda crear su cuenta.</span>
      ) : !link ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={isPending}
            onClick={() => {
              setError(null);
              startTransition(async () => {
                try {
                  const res = await createCustomerPasswordLink({ employeeId, customerId });
                  setLink({ url: `${publicOrigin()}/cuenta/contrasena?link=${res.token}`, days: res.days });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "No se pudo crear el link.");
                }
              });
            }}
          >
            {isPending ? "Creando…" : passwordSetAt ? "Link para cambiar contraseña" : "Link para crear contraseña"}
          </Button>
          {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2" role="status">
          {digits && (
            <a
              href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}
            >
              Enviar link por WhatsApp
            </a>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link.url);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Link copiado" : "Copiar link"}
          </Button>
          <span className="text-sm text-muted-foreground">Sirve una vez y vence en {link.days} días. Los links anteriores ya no sirven.</span>
        </div>
      )}
    </div>
  );
}
