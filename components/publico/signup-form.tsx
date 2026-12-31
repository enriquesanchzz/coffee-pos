"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PawPrint } from "lucide-react";
import { cn } from "@/lib/utils";
import { passwordProblem, PASSWORD_MIN } from "@/lib/customer-account-rules";
import {
  collectErrors,
  focusFirstError,
  formatPhoneInput,
  invalidProps,
  missingPhoneDigits,
  pastDateProblem,
  phoneProblem,
  requiredProblem,
  todayKey,
  withoutError,
  type FieldErrors,
} from "@/lib/form-check";
import { useTrackStoreVisits } from "./back-button";
import { CARD_CODE_KEY } from "./install-card-hint";
import { LaunchCountdown, useLaunchRefresh } from "./launch-countdown";

// Registro por pasos de la página de registro (store-coming-soon.tsx):
// nombre → datos → mascota → listo. La cuenta se crea al terminar "datos"
// (POST /api/registro, lib/public-signup.ts valida todo de nuevo); la mascota
// se agrega después, ya con sesión (POST /api/cuenta/mascotas), así que
// cerrar la página en ese paso no pierde nada.

type Step = "inicio" | "datos" | "mascota" | "final";

export type ReturningCustomer = {
  name: string;
  cardCode: string | null;
  pets: string[];
  // Un saldo por negocio visible (label solo si son varios).
  points: { label: string | null; points: number }[];
};

const NO_POINTS: ReturningCustomer["points"] = [{ label: null, points: 0 }];
const SPECIES = [
  { value: "PERRO", label: "Perro" },
  { value: "GATO", label: "Gato" },
] as const;
const PET_ERROR = "No se pudo guardar tu mascota. Intenta de nuevo.";

const field =
  "w-full min-w-0 border-2 border-pdp-ink bg-pdp-surface px-[18px] text-xl font-medium text-pdp-ink placeholder:text-pdp-text-2 aria-[invalid=true]:border-pdp-error";
const primary = "w-full bg-pdp-ink px-5 font-bold text-pdp-surface disabled:opacity-60";
const textLink = "font-semibold underline underline-offset-[3px]";
const panel = "flex flex-col gap-3.5 rounded-[26px] bg-pdp-surface p-5";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

export function SignupForm({
  siteName,
  logoUrl,
  signupEnabled,
  launch,
  storeOpen,
  topReward,
  welcome,
  welcomeMinPurchase,
  birthdayPetPercent,
  maxPets,
  whatsappHref,
  customer,
  children,
}: {
  siteName: string;
  logoUrl: string | null;
  signupEnabled: boolean;
  // null = la tienda ya abrió o no tiene fecha.
  launch: { at: number; label: string } | null;
  storeOpen: boolean;
  // Lo más que dan los niveles ("gana hasta 30% de descuento"); null = nada.
  topReward: string | null;
  // Cupón de bienvenida ("$20" / "10%") y su compra mínima (0 = sin mínimo).
  welcome: string | null;
  welcomeMinPurchase: number;
  birthdayPetPercent: number;
  maxPets: number;
  whatsappHref: string | null;
  customer: ReturningCustomer | null;
  // Premios, entre el formulario y el segundo "Quiero mi tarjeta".
  children: React.ReactNode;
}) {
  const router = useRouter();
  // `customer` solo decide el paso inicial: al registrarse, la página se
  // vuelve a pedir con sesión y no debe brincar al saludo de regreso.
  const [step, setStep] = useState<Step>(customer ? "final" : "inicio");
  const [returning] = useState(customer !== null);
  const [name, setName] = useState(customer?.name ?? "");
  const [cardCode, setCardCode] = useState(customer?.cardCode ?? null);
  const [pets, setPets] = useState<string[]>(customer?.pets ?? []);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  const points = returning && customer?.points.length ? customer.points : NO_POINTS;

  useTrackStoreVisits();
  useLaunchRefresh(launch?.at ?? null, step === "datos" || step === "mascota");

  // Cada paso empieza arriba, con el foco en su título.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    window.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, [step]);

  const firstName = name.trim().split(/\s+/)[0];
  const [title, subtitle] = {
    inicio: [
      "Ellos estrenan. Tú ganas.",
      topReward ? `Obtén gratis tu tarjeta y ${topReward}.` : "Obtén gratis tu tarjeta.",
    ],
    datos: [`Ya casi es tuya, ${firstName}`, "Este es el último paso."],
    mascota: [`¡Es tuya, ${firstName}!`, "Ahora súmale a tu mascota."],
    final: [
      returning ? `Hola de nuevo, ${firstName}` : `¡Todo listo, ${firstName}!`,
      launch ? `Estrénala en línea el ${launch.label}.` : storeOpen ? "Ya puedes estrenarla en línea." : "Tu tarjeta ya está lista.",
    ],
  }[step];

  function focusName(e: React.MouseEvent) {
    e.preventDefault();
    window.scrollTo({ top: 0 });
    document.getElementById("signup-name")?.focus({ preventScroll: true });
  }

  return (
    <>
      <section data-paso={step} aria-labelledby="registro-titulo" className="relative bg-pdp-honey">
        {/* Recortadas en su propia capa: si las recorta la sección, enfocar un
            campo puede desplazarla de lado. */}
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
          <Paw className="-left-[110px] top-[190px] w-[300px] -rotate-[24deg]" />
          <Paw className="-bottom-[90px] -right-[120px] w-[380px] rotate-[18deg]" />
        </div>
        <div className="relative mx-auto flex w-full max-w-[1160px] flex-col-reverse items-center justify-between gap-x-[72px] gap-y-[34px] px-5 pb-10 pt-[22px] md:flex-row">
          <div className="flex w-full min-w-0 max-w-[540px] flex-col gap-[18px] md:flex-1">
            <div className="flex flex-col gap-2">
              <h1
                id="registro-titulo"
                ref={titleRef}
                tabIndex={-1}
                className="text-balance break-words text-[clamp(42px,5.6vw,72px)] font-bold leading-none tracking-[-1.2px] !outline-none"
              >
                {title}
              </h1>
              <p className="text-xl font-medium leading-[27px]">{subtitle}</p>
            </div>
            {welcome && (step === "inicio" || (step === "final" && !returning)) && (
              <div className="flex items-center gap-3 rounded-[18px] bg-pdp-cream py-2 pl-2.5 pr-4" data-testid="regalo-bienvenida">
                <span className="flex-shrink-0 rounded-xl bg-pdp-ink px-[11px] py-[7px] text-2xl font-bold leading-7 text-pdp-honey">
                  {welcome}
                </span>
                <span className="text-[17px] leading-[21px]">
                  <strong className="font-bold">Regalo de bienvenida</strong>
                  <br />
                  {welcomeMinPurchase > 0
                    ? `En compras desde $${welcomeMinPurchase.toLocaleString("es-MX")}. Se activa al confirmar tu teléfono en la tienda`
                    : "Se activa al confirmar tu teléfono en la tienda"}
                </span>
              </div>
            )}

            {step === "inicio" && (
              <div className="flex flex-col gap-3">
                {signupEnabled ? (
                  <NameStep name={name} onChange={setName} onDone={() => setStep("datos")} />
                ) : (
                  <p className="font-medium">
                    El registro abre pronto.{" "}
                    {whatsappHref && (
                      <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={textLink}>
                        Escríbenos por WhatsApp.
                      </a>
                    )}
                  </p>
                )}
                {launch && <p className="text-balance text-center text-[17px] font-medium">Abrimos en línea el {launch.label}</p>}
              </div>
            )}
            {step === "datos" && (
              <DetailsStep
                name={name}
                whatsappHref={whatsappHref}
                onDone={(code) => {
                  setCardCode(code);
                  try {
                    localStorage.setItem(CARD_CODE_KEY, code);
                  } catch {}
                  setStep("mascota");
                  // Ya hay sesión: que "atrás" no muestre otra vez el registro.
                  router.refresh();
                }}
              />
            )}
            {step === "mascota" && (
              <PetStep
                birthdayPercent={birthdayPetPercent}
                onDone={(pet) => {
                  setPets((p) => [...p, pet]);
                  setStep("final");
                  router.refresh();
                }}
                onSkip={() => setStep("final")}
              />
            )}
            {step === "final" && (
              <div className="flex flex-col gap-3.5">
                {launch && <LaunchCountdown launchAt={launch.at} />}
                {pets.length < maxPets && (
                  <button
                    type="button"
                    onClick={() => setStep("mascota")}
                    className="min-h-[60px] rounded-[20px] border-2 border-pdp-ink px-5 text-[19px] font-semibold"
                  >
                    {pets.length > 0 ? "Agregar otra mascota" : "Agregar a tu mascota"}
                  </button>
                )}
                {cardCode && (
                  <Link
                    href={`/lealtad/${cardCode}${returning ? "" : "?nuevo=1"}`}
                    className={cn(textLink, "inline-flex min-h-11 items-center self-center text-[17px]")}
                  >
                    Ver mi tarjeta
                  </Link>
                )}
              </div>
            )}
          </div>

          <CardPreview siteName={siteName} logoUrl={logoUrl} name={name.trim() || "Tu nombre"} pets={pets} points={points} />
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-[1160px] flex-col gap-5 px-5 pb-11 pt-10 empty:hidden">
        {children}
        {step === "inicio" && signupEnabled && (
          <a
            href="#signup-name"
            onClick={focusName}
            className="flex min-h-[66px] w-full max-w-[440px] items-center justify-center self-center rounded-[20px] bg-pdp-honey px-5 text-[22px] font-bold"
          >
            Quiero mi tarjeta
          </a>
        )}
      </section>
    </>
  );
}

// ── Pasos ───────────────────────────────────────────────────────────────

function NameStep({ name, onChange, onDone }: { name: string; onChange: (name: string) => void; onDone: () => void }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const found = collectErrors({ "signup-name": requiredProblem(name, "Escribe tu nombre para empezar.", 2) });
        setErrors(found);
        if (found["signup-name"]) focusFirstError(found, ["signup-name"]);
        else onDone();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="signup-name" className="font-semibold">
          ¿Cómo te llamas?
        </label>
        <input
          id="signup-name"
          autoComplete="given-name"
          placeholder="Tu nombre"
          maxLength={80}
          required
          value={name}
          {...invalidProps("signup-name", errors)}
          onChange={(e) => {
            onChange(e.target.value);
            setErrors({});
          }}
          className={cn(field, "h-[62px] rounded-[18px] px-5 text-[21px]")}
        />
      </div>
      {/* Sobre miel el rojo no contrasta: va en verde. */}
      {errors["signup-name"] && (
        <p id="signup-name-error" role="alert" className="font-semibold">
          {errors["signup-name"]}
        </p>
      )}
      <button type="submit" className={cn(primary, "min-h-[66px] rounded-[20px] text-[22px]")}>
        Quiero mi tarjeta
      </button>
    </form>
  );
}

function DetailsStep({ name, whatsappHref, onDone }: { name: string; whatsappHref: string | null; onDone: (cardCode: string) => void }) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<{ message: string; duplicate: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);
  const clear = (id: string) => setErrors((f) => withoutError(f, id));

  const missingChars = PASSWORD_MIN - password.length;
  const passwordHint =
    password && missingChars > 0 ? (missingChars === 1 ? "Falta 1 carácter" : `Faltan ${missingChars} caracteres`) : null;

  function fail(message: string, duplicate = false) {
    setFailure({ message, duplicate });
    setSending(false);
    requestAnimationFrame(() => failureRef.current?.focus());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setFailure(null);
    const found = collectErrors({
      "signup-phone":
        missingPhoneDigits(phone) ??
        phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Escribe los 10 dígitos." }),
      "signup-password": password ? (passwordHint ?? passwordProblem(password, phone)) : `Usa ${PASSWORD_MIN} caracteres o más.`,
      "signup-privacy": privacyAccepted ? null : "Acéptalo para obtener tu tarjeta.",
    });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstError(found, ["signup-phone", "signup-password", "signup-privacy"]);
      return;
    }
    setSending(true);
    try {
      const { data } = await post("/api/registro", { name, phone, password, whatsappOptIn, privacyAccepted, website });
      if (data?.ok && typeof data.cardCode === "string") {
        onDone(data.cardCode);
        return;
      }
      fail(
        typeof data?.error === "string" ? data.error : "No se pudo completar el registro. Intenta de nuevo.",
        data?.duplicatePhone === true
      );
    } catch {
      fail("No hay conexión. Revisa tu internet e intenta de nuevo.");
    }
  }

  return (
    <form noValidate onSubmit={submit} className={panel}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="signup-phone" className="font-semibold">
          Tu WhatsApp
        </label>
        <input
          id="signup-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="10 dígitos"
          required
          value={phone}
          {...invalidProps("signup-phone", errors, !errors["signup-phone"] && missingPhoneDigits(phone) ? "signup-phone-hint" : undefined)}
          onChange={(e) => {
            // Al corregir a la mitad no se reacomoda, para no mover el cursor.
            const { value, selectionStart } = e.target;
            setPhone(selectionStart === null || selectionStart === value.length ? formatPhoneInput(value) : value);
            clear("signup-phone");
          }}
          className={cn(field, "h-[58px] rounded-2xl")}
        />
        <FieldNote id="signup-phone" error={errors["signup-phone"]} hint={missingPhoneDigits(phone)} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="signup-password" className="font-semibold">
          Crea una contraseña
        </label>
        <div className="relative">
          <input
            id="signup-password"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            placeholder={`${PASSWORD_MIN} caracteres o más`}
            required
            value={password}
            {...invalidProps("signup-password", errors, !errors["signup-password"] && passwordHint ? "signup-password-hint" : undefined)}
            onChange={(e) => {
              setPassword(e.target.value);
              clear("signup-password");
            }}
            className={cn(field, "h-[58px] rounded-2xl pr-24")}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Ocultar contraseña" : "Ver contraseña"}
            className={cn(textLink, "absolute right-1.5 top-[7px] h-11 px-3 text-base")}
          >
            {visible ? "Ocultar" : "Ver"}
          </button>
        </div>
        <FieldNote id="signup-password" error={errors["signup-password"]} hint={passwordHint} />
      </div>

      <div className="flex flex-col">
        <label className="flex min-h-[46px] cursor-pointer items-center gap-3 text-[17px]">
          <input
            id="signup-privacy"
            type="checkbox"
            required
            className="!h-[26px] !w-[26px] flex-shrink-0"
            checked={privacyAccepted}
            {...invalidProps("signup-privacy", errors)}
            onChange={(e) => {
              setPrivacyAccepted(e.target.checked);
              clear("signup-privacy");
            }}
          />
          <span>
            Acepto el{" "}
            <Link href="/privacidad" target="_blank" className="underline underline-offset-[3px]">
              aviso de privacidad
            </Link>
          </span>
        </label>
        <FieldNote id="signup-privacy" error={errors["signup-privacy"]} />
        <p className="text-sm text-pdp-text-2">
          Consulta las{" "}
          <Link href="/terminos#lealtad" target="_blank" className="underline underline-offset-[3px]">
            reglas del programa de lealtad
          </Link>
          .
        </p>
        <label className="flex min-h-[46px] cursor-pointer items-center gap-3 text-[17px]">
          <input
            type="checkbox"
            className="!h-[26px] !w-[26px] flex-shrink-0"
            checked={whatsappOptIn}
            onChange={(e) => setWhatsappOptIn(e.target.checked)}
          />
          <span>Quiero promociones por WhatsApp</span>
        </label>
      </div>

      {/* Campo trampa para bots: fuera de la vista y del teclado. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="signup-website">No llenar</label>
        <input id="signup-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      {failure && (
        <FormFailure innerRef={failureRef}>
          {failure.duplicate ? (
            <>
              Ese teléfono ya tiene tarjeta.{" "}
              <Link href="/cuenta/entrar" className="underline underline-offset-[3px]">
                Entra a tu cuenta
              </Link>{" "}
              o{" "}
              {whatsappHref ? (
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]">
                  escríbenos por WhatsApp
                </a>
              ) : (
                "escríbenos por WhatsApp"
              )}
              .
            </>
          ) : (
            failure.message
          )}
        </FormFailure>
      )}
      <button type="submit" disabled={sending} className={cn(primary, "min-h-[66px] rounded-[20px] text-[22px]")}>
        {sending ? "Creando tu tarjeta…" : "Obtener mi tarjeta"}
      </button>
    </form>
  );
}

function PetStep({ birthdayPercent, onDone, onSkip }: { birthdayPercent: number; onDone: (name: string) => void; onSkip: () => void }) {
  const [species, setSpecies] = useState<(typeof SPECIES)[number]["value"]>("PERRO");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);
  const clear = (id: string) => setErrors((f) => withoutError(f, id));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setFailure(null);
    const found = collectErrors({
      "pet-name": requiredProblem(name, "Escribe su nombre."),
      "pet-birth": birthDate ? pastDateProblem(birthDate, "La fecha") : "Elige su cumpleaños.",
    });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstError(found, ["pet-name", "pet-birth"]);
      return;
    }
    setSending(true);
    let message = PET_ERROR;
    try {
      const { status, data } = await post("/api/cuenta/mascotas", { name, species, birthDate });
      if (data?.ok) {
        onDone(name.trim());
        return;
      }
      // Un dato que el servidor no aceptó se explica; lo demás, genérico.
      if (status === 400 && typeof data?.error === "string") message = data.error;
    } catch {}
    setFailure(message);
    setSending(false);
    requestAnimationFrame(() => failureRef.current?.focus());
  }

  return (
    <form noValidate onSubmit={submit} className={panel}>
      <h2 className="text-balance text-[25px] font-bold leading-[30px]">
        {birthdayPercent > 0 ? `Gana ${birthdayPercent}% en el cumpleaños de tu mascota` : "Agrega a tu mascota"}
      </h2>
      <div role="group" aria-label="Tipo de mascota" className="grid grid-cols-2 gap-2">
        {SPECIES.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={species === s.value}
            onClick={() => setSpecies(s.value)}
            className={cn(
              "h-[54px] rounded-2xl border-2 border-pdp-ink text-[19px] font-semibold",
              species === s.value ? "bg-pdp-ink text-pdp-surface" : "bg-pdp-surface text-pdp-ink"
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="pet-name" className="font-semibold">
          Se llama
        </label>
        <input
          id="pet-name"
          autoComplete="off"
          maxLength={60}
          required
          value={name}
          {...invalidProps("pet-name", errors)}
          onChange={(e) => {
            setName(e.target.value);
            clear("pet-name");
          }}
          className={cn(field, "h-14 rounded-2xl")}
        />
        <FieldNote id="pet-name" error={errors["pet-name"]} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="pet-birth" className="font-semibold">
          Cumple años el
        </label>
        <input
          id="pet-birth"
          type="date"
          min="1990-01-01"
          max={todayKey()}
          required
          value={birthDate}
          {...invalidProps("pet-birth", errors)}
          onChange={(e) => {
            setBirthDate(e.target.value);
            clear("pet-birth");
          }}
          className={cn(field, "h-14 appearance-none rounded-2xl text-[19px]")}
        />
        <FieldNote id="pet-birth" error={errors["pet-birth"]} />
      </div>
      {failure && <FormFailure innerRef={failureRef}>{failure}</FormFailure>}
      <button type="submit" disabled={sending} className={cn(primary, "min-h-16 rounded-[20px] text-[21px]")}>
        {sending ? "Guardando…" : "Agregar a mi tarjeta"}
      </button>
      <button type="button" onClick={onSkip} className={cn(textLink, "min-h-11 text-[17px]")}>
        Ahora no
      </button>
    </form>
  );
}

// ── Piezas ──────────────────────────────────────────────────────────────

// Error del campo o, mientras se escribe, lo que falta.
function FieldNote({ id, error, hint }: { id: string; error?: string; hint?: string | null }) {
  if (error) {
    return (
      <p id={`${id}-error`} className="text-base font-medium leading-[21px] text-pdp-error">
        {error}
      </p>
    );
  }
  if (!hint) return null;
  return (
    <p id={`${id}-hint`} className="text-base leading-[21px] text-pdp-text-2">
      {hint}
    </p>
  );
}

function FormFailure({ innerRef, children }: { innerRef: React.Ref<HTMLDivElement>; children: React.ReactNode }) {
  return (
    <div
      ref={innerRef}
      tabIndex={-1}
      role="alert"
      className="rounded-2xl border-2 border-pdp-error p-3 text-[17px] font-medium leading-[22px] text-pdp-error"
    >
      {children}
    </div>
  );
}

function Paw({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="-44 -50 88 80" fill="currentColor" className={cn("pointer-events-none absolute text-pdp-honey-dark", className)}>
      <path d="M0 -13C17 -13 31 -1 31 11C31 23 21 27 13 24C8 22 4 20 0 20C-4 20 -8 22 -13 24C-21 27 -31 23 -31 11C-31 -1 -17 -13 0 -13Z" />
      <ellipse cx="-29" cy="-19" rx="9.5" ry="11.5" />
      <ellipse cx="-11.6" cy="-33" rx="9.9" ry="12.2" />
      <ellipse cx="11.6" cy="-33" rx="9.9" ry="12.2" />
      <ellipse cx="29" cy="-19" rx="9.5" ry="11.5" />
    </svg>
  );
}

function CardPreview({
  siteName,
  logoUrl,
  name,
  pets,
  points,
}: {
  siteName: string;
  logoUrl: string | null;
  name: string;
  pets: string[];
  points: ReturningCustomer["points"];
}) {
  return (
    <div data-testid="tarjeta-registro" className="relative w-full min-w-0 max-w-[460px] px-2 pb-3.5 pt-2.5 md:flex-1">
      <div aria-hidden="true" className="absolute inset-x-2 bottom-3.5 top-2.5 rotate-[5deg] rounded-[28px] bg-pdp-caramel-dark" />
      <div className="pdp-tarjeta relative flex aspect-[1.62] flex-col justify-between overflow-hidden rounded-[28px] bg-pdp-ink px-6 py-[22px] text-pdp-cream">
        <div aria-hidden="true" className="absolute -bottom-10 -right-[34px] flex h-[196px] w-[196px] items-center justify-center rounded-full bg-pdp-cream">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" width={136} height={136} className="-ml-3.5 -mt-4 h-[136px] w-[136px] object-contain" />
          ) : (
            <PawPrint className="-ml-3.5 -mt-4 h-24 w-24 text-pdp-caramel-dark" strokeWidth={1.5} />
          )}
        </div>
        <div className="relative flex flex-col gap-0.5">
          <p className="text-base font-medium leading-5 text-pdp-honey">Club {siteName}</p>
          {/* Un nombre largo va más chico y angosto para no quedar sobre el logo. */}
          <p
            className={cn(
              "line-clamp-2 font-bold tracking-[-0.4px] [overflow-wrap:anywhere]",
              name.length > 10 ? "max-w-[58%] text-2xl leading-7" : "text-[34px] leading-[38px]"
            )}
          >
            {name}
          </p>
          {pets.length > 0 && <p className="line-clamp-1 max-w-[58%] leading-6 [overflow-wrap:anywhere]">y {pets.join(", ")}</p>}
        </div>
        <div className="relative flex gap-5">
          {points.map((p) => (
            <p key={p.label ?? "puntos"} className="flex flex-col">
              <span className="text-5xl font-bold leading-[46px] text-pdp-honey">{p.points}</span>
              <span className="text-[17px] leading-[22px]">{p.label ?? (p.points === 1 ? "punto" : "puntos")}</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
