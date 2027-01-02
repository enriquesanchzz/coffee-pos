"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { collectErrors, errorSummary, focusFirstError, invalidProps, phoneProblem, type FieldErrors, withoutError } from "@/lib/form-check";
import { passwordProblem } from "@/lib/customer-account-rules";
import { PasswordField } from "./password-field";
import { PdpAlert, PdpFieldError, PdpLabel, pdpBigButton, pdpBigInput, pdpSecondaryButton } from "./pdp-field";
import { CARD_CODE_KEY } from "./install-card-hint";
import { useStoreFavorites } from "./store-favorites";

// Formularios de la cuenta del cliente (/cuenta/*). Todos hablan con
// /api/cuenta/* (lib/customer-account.ts valida todo de nuevo) y, al salir
// bien, recargan la página completa para que el encabezado vea la sesión.

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return ((await res.json().catch(() => null)) as { ok: boolean; error?: string } | null) ?? { ok: false, error: "Intenta de nuevo." };
  } catch {
    return { ok: false, error: "No hay conexión. Revisa tu internet e intenta de nuevo." };
  }
}

function useFormState() {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  return {
    fieldErrors,
    error,
    sending,
    errorRef,
    clear: (id: string) => setFieldErrors((f) => withoutError(f, id)),
    // true = hay errores de captura (ya marcados).
    check(checks: Record<string, string | null>, order: string[]) {
      setError(null);
      const errors = collectErrors(checks);
      setFieldErrors(errors);
      if (Object.keys(errors).length === 0) return false;
      setError(errorSummary(errors));
      focusFirstError(errors, order);
      return true;
    },
    async send(url: string, body: unknown, onOk: () => void) {
      setSending(true);
      const res = await postJson(url, body);
      if (res.ok) {
        onOk();
        // Las que navegan no llegan a verlo; las que se quedan, sí.
        setSending(false);
        return;
      }
      setSending(false);
      setError(res.error ?? "Intenta de nuevo.");
      requestAnimationFrame(() => errorRef.current?.focus());
    },
  };
}

function FormError({ state }: { state: ReturnType<typeof useFormState> }) {
  if (!state.error) return null;
  return (
    <div ref={state.errorRef} tabIndex={-1}>
      <PdpAlert>{state.error}</PdpAlert>
    </div>
  );
}

// next: a dónde va al entrar (rutas fijas de la página, nunca una URL libre).
// forgotHref: WhatsApp de la tienda para pedir el link de contraseña nueva
// (lo manda caja, un solo uso; null = sin número en Configuración).
export function LoginForm({
  signupEnabled,
  forgotHref,
  next = "/cuenta",
}: {
  signupEnabled: boolean;
  forgotHref: string | null;
  next?: "/cuenta" | "/tienda/carrito" | "/tienda/carrito?pedir=pago";
}) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const state = useFormState();

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          state.check(
            {
              "login-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Escribe tu teléfono." }),
              "login-password": password ? null : "Escribe tu contraseña.",
            },
            ["login-phone", "login-password"]
          )
        )
          return;
        void state.send("/api/cuenta/entrar", { phone, password }, () => window.location.assign(next));
      }}
    >
      <div className="flex flex-col gap-1.5">
        <PdpLabel htmlFor="login-phone" className="text-lg font-semibold">
          Tu WhatsApp
        </PdpLabel>
        <input
          id="login-phone"
          type="tel"
          inputMode="tel"
          autoComplete="username"
          placeholder="10 dígitos"
          maxLength={20}
          required
          value={phone}
          {...invalidProps("login-phone", state.fieldErrors)}
          onChange={(e) => {
            setPhone(e.target.value);
            state.clear("login-phone");
          }}
          className={pdpBigInput}
        />
        <PdpFieldError id="login-phone-error" live={false}>
          {state.fieldErrors["login-phone"]}
        </PdpFieldError>
      </div>
      <PasswordField
        id="login-password"
        label="Contraseña"
        autoComplete="current-password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          state.clear("login-password");
        }}
        errors={state.fieldErrors}
      />
      <FormError state={state} />
      <button type="submit" className={pdpBigButton} disabled={state.sending}>
        {state.sending ? "Entrando…" : "Entrar"}
      </button>
      <div className="flex flex-col items-center gap-1 text-center">
        {forgotHref && (
          <a
            href={forgotHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center font-semibold underline underline-offset-[3px]"
          >
            Olvidé mi contraseña
          </a>
        )}
        <p className="text-base">
          {forgotHref ? "Pídenos por WhatsApp un link para crear otra." : "¿Olvidaste tu contraseña? Pídenos un link para crear otra."} Si ya abriste tu tarjeta en
          este celular, tu primera contraseña la creas desde ahí.
        </p>
      </div>
      {signupEnabled && (
        <div className="mt-2 flex flex-col gap-3.5 rounded-pdp-card bg-pdp-honey p-[22px]">
          <p className="text-[26px] font-bold leading-[29px]">¿Aún sin tarjeta? Es gratis.</p>
          <Link
            href="/registro"
            className="inline-flex min-h-[58px] items-center justify-center rounded-[20px] border-2 border-pdp-ink px-4 text-[19px] font-bold"
          >
            Quiero mi tarjeta
          </Link>
        </div>
      )}
    </form>
  );
}

// Crear contraseña: con link de caja ({ link }) o desde la tarjeta
// ({ tarjeta }). La sesión queda abierta y se va a /cuenta.
export function SetPasswordForm({ phone, source }: { phone: string | null; source: { link: string } | { tarjeta: string } }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const state = useFormState();
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          state.check(
            {
              "new-password": password ? passwordProblem(password, phone) : "Escribe tu nueva contraseña.",
              "confirm-password": confirm === password ? null : "Las contraseñas no coinciden.",
            },
            ["new-password", "confirm-password"]
          )
        )
          return;
        void state.send("/api/cuenta/contrasena", { ...source, password }, () => window.location.assign("/cuenta?lista=1"));
      }}
    >
      <PasswordField
        id="new-password"
        label="Nueva contraseña"
        autoComplete="new-password"
        hint="Mínimo 8 caracteres."
        value={password}
        onChange={(v) => {
          setPassword(v);
          state.clear("new-password");
        }}
        errors={state.fieldErrors}
      />
      <PasswordField
        id="confirm-password"
        label="Repite la contraseña"
        autoComplete="new-password"
        value={confirm}
        onChange={(v) => {
          setConfirm(v);
          state.clear("confirm-password");
        }}
        errors={state.fieldErrors}
      />
      <FormError state={state} />
      <button type="submit" className={pdpBigButton} disabled={state.sending}>
        {state.sending ? "Guardando…" : "Guardar contraseña"}
      </button>
    </form>
  );
}

export function ChangePasswordForm({ phone }: { phone: string | null }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const state = useFormState();
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setDone(false);
        if (
          state.check(
            {
              "current-password": current ? null : "Escribe tu contraseña actual.",
              "changed-password": password ? passwordProblem(password, phone) : "Escribe tu nueva contraseña.",
            },
            ["current-password", "changed-password"]
          )
        )
          return;
        void state.send("/api/cuenta/contrasena", { current, password }, () => {
          setCurrent("");
          setPassword("");
          setDone(true);
        });
      }}
    >
      <PasswordField
        id="current-password"
        label="Contraseña actual"
        autoComplete="current-password"
        value={current}
        onChange={(v) => {
          setCurrent(v);
          state.clear("current-password");
        }}
        errors={state.fieldErrors}
      />
      <PasswordField
        id="changed-password"
        label="Nueva contraseña"
        autoComplete="new-password"
        hint="Mínimo 8 caracteres. Se cerrará tu sesión en los demás celulares."
        value={password}
        onChange={(v) => {
          setPassword(v);
          state.clear("changed-password");
        }}
        errors={state.fieldErrors}
      />
      <FormError state={state} />
      {done && (
        <p role="status" className="font-medium">
          Listo, cambiamos tu contraseña.
        </p>
      )}
      <button type="submit" className={cn(pdpSecondaryButton, "h-12")} disabled={state.sending}>
        {state.sending ? "Guardando…" : "Cambiar contraseña"}
      </button>
    </form>
  );
}

// Cerrar sesión: también olvida en este celular la tarjeta y los favoritos
// (puede ser un celular prestado).
export function SignOutButton() {
  const [sending, setSending] = useState(false);
  return (
    <button
      type="button"
      disabled={sending}
      className={cn(pdpSecondaryButton, "h-12 gap-2")}
      onClick={async () => {
        setSending(true);
        await postJson("/api/cuenta/salir", {});
        try {
          localStorage.removeItem(CARD_CODE_KEY);
        } catch {}
        useStoreFavorites.getState().clearLocal();
        window.location.assign("/cuenta/entrar");
      }}
    >
      <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      {sending ? "Cerrando…" : "Cerrar sesión"}
    </button>
  );
}
