"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { UserPlus } from "lucide-react";
import {
  confirmWebCustomer as confirmWebCustomerAction,
  listPendingWebSignups as listPendingWebSignupsAction,
} from "@/actions/customers";
import { SendCardWhatsApp, type CardSendResult } from "@/components/clientes/send-card-whatsapp";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { withActionErrors } from "@/lib/action-result";
import { displayPhone } from "@/lib/store-text";
import { formatDateTime } from "@/lib/time";
import { confirmPhoneHref, webSignupsLabel, type WebSignup } from "@/lib/web-signups-shared";
import { useBusinessSettings } from "./business-settings-context";
import { useOnlineOrders } from "./online-orders-context";

const listPendingWebSignups = withActionErrors(listPendingWebSignupsAction);
const confirmWebCustomer = withActionErrors(confirmWebCustomerAction);

type Confirmed = { cardCode: string | null; couponCode: string | null; whatsapp: CardSendResult };

// Alerta de la barra de módulos: clientes que se registraron en línea y
// esperan que alguien confirme su teléfono. Al confirmarlo se activa su cupón
// de bienvenida y le llega su tarjeta por WhatsApp (sola si aceptó recibirlo y
// la conexión está activa; si no, con el botón).
export function WebSignups({ employeeId }: { employeeId: string }) {
  const { counts, refresh } = useOnlineOrders();
  const pending = counts?.registros ?? 0;
  const [open, setOpen] = useState(false);

  return (
    <>
      {pending > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="registros-barra"
          aria-label={webSignupsLabel(pending)}
          className="inline-flex h-11 flex-shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-warning/40 bg-warning-muted px-3 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-full md:px-1 md:focus-visible:ring-primary-foreground"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span className="hidden tabular-nums md:inline">{pending}</span>
          <span className="md:hidden">{webSignupsLabel(pending)}</span>
        </button>
      )}
      {/* Fuera de la barra: así no hereda sus colores. */}
      {open &&
        createPortal(
          <Dialog open onOpenChange={setOpen} title="Clientes por confirmar">
            <SignupList employeeId={employeeId} pending={pending} onConfirmed={refresh} />
          </Dialog>,
          document.body
        )}
    </>
  );
}

function SignupList({ employeeId, pending, onConfirmed }: { employeeId: string; pending: number; onConfirmed: () => void }) {
  const [signups, setSignups] = useState<WebSignup[] | null>(null);
  const [confirmed, setConfirmed] = useState<Record<string, Confirmed>>({});
  const [error, setError] = useState<string | null>(null);

  // Se vuelve a leer si llega otro con la lista abierta. Los ya confirmados
  // se quedan a la vista, para poder mandarles su tarjeta.
  useEffect(() => {
    let current = true;
    listPendingWebSignups({ employeeId })
      .then((next) => {
        if (!current) return;
        setError(null);
        setSignups((prev) => [...(prev ?? []).filter((s) => !next.some((n) => n.id === s.id)), ...next]);
      })
      .catch((err) => current && setError(err instanceof Error ? err.message : "No se pudo leer la lista."));
    return () => {
      current = false;
    };
  }, [employeeId, pending]);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">
        Se registraron en línea. Escríbeles para saber si el teléfono es suyo. Al confirmarlo se activa su cupón de bienvenida.
      </p>
      {error && <Alert variant="error">{error}</Alert>}
      {signups === null && !error && <p role="status">Cargando…</p>}
      {signups?.length === 0 && <p>No hay clientes por confirmar.</p>}
      <ul className="flex flex-col divide-y divide-border">
        {signups?.map((s) => (
          <SignupRow
            key={s.id}
            employeeId={employeeId}
            signup={s}
            confirmed={confirmed[s.id] ?? null}
            onConfirmed={(result) => {
              setConfirmed((prev) => ({ ...prev, [s.id]: result }));
              onConfirmed();
            }}
          />
        ))}
      </ul>
    </div>
  );
}

function SignupRow({
  employeeId,
  signup,
  confirmed,
  onConfirmed,
}: {
  employeeId: string;
  signup: WebSignup;
  confirmed: Confirmed | null;
  onConfirmed: (result: Confirmed) => void;
}) {
  const { publicSiteName } = useBusinessSettings();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const askHref = confirmPhoneHref(signup, publicSiteName);

  return (
    <li className="flex flex-col gap-2 py-3" data-testid="registro-por-confirmar">
      <div>
        <p className="font-semibold">{signup.name}</p>
        <p className="text-muted-foreground">
          {displayPhone(signup.phone)} · {formatDateTime(signup.createdAt)}
        </p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {confirmed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="font-medium">
            Teléfono confirmado.
          </p>
          {confirmed.cardCode && (
            <SendCardWhatsApp
              customerId={signup.id}
              phone={signup.phone}
              loyaltyCardCode={confirmed.cardCode}
              welcomeCouponCode={confirmed.couponCode}
              initialResult={confirmed.whatsapp}
              className="min-h-11"
            />
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {askHref && (
            <a href={askHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "h-11" })}>
              Escribirle por WhatsApp
            </a>
          )}
          <Button
            type="button"
            className="h-11"
            disabled={isPending}
            onClick={() => {
              setError(null);
              startTransition(async () => {
                try {
                  const updated = await confirmWebCustomer({ employeeId, customerId: signup.id });
                  onConfirmed({
                    cardCode: updated.loyaltyCode ?? null,
                    couponCode: updated.activatedWelcomeCode,
                    whatsapp: updated.whatsapp,
                  });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "No se pudo confirmar.");
                }
              });
            }}
          >
            {isPending ? "Confirmando…" : "Confirmar teléfono"}
          </Button>
        </div>
      )}
      {!confirmed && !signup.whatsappOptIn && (
        <p className="text-xs text-muted-foreground">No aceptó avisos automáticos: al confirmar, mándale su tarjeta con el botón.</p>
      )}
    </li>
  );
}
