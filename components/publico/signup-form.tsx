"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PetSpecies } from "@prisma/client";
import { cn } from "@/lib/utils";
import { CategoryChips } from "./category-chips";
import { passwordProblem } from "@/lib/customer-account-rules";
import { PasswordField } from "./password-field";
import { PdpAlert, PdpFieldError, PdpLabel, pdpInput, pdpPrimaryButton, pdpSecondaryButton } from "./pdp-field";
import {
  collectErrors,
  errorSummary,
  focusFirstError,
  invalidProps,
  pastDateProblem,
  phoneProblem,
  requiredProblem,
  todayKey,
  withoutError,
  type FieldErrors,
} from "@/lib/form-check";

// Registro en línea (patadeperro.club/registro). Manda a POST /api/registro
// (lib/public-signup.ts valida todo de nuevo) y, si sale bien, abre la
// tarjeta del cliente.

type PetDraft = { key: number; name: string; species: PetSpecies; birthDate: string; allergies: string };

const SPECIES_OPTIONS = [
  { value: "PERRO", label: "Perro" },
  { value: "GATO", label: "Gato" },
  { value: "OTRO", label: "Otro" },
] as const;

const MAX_PETS = 5;

export function SignupForm({ welcomePercent }: { welcomePercent: number }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [pets, setPets] = useState<PetDraft[]>([]);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  const nextKey = useRef(1);
  const errorRef = useRef<HTMLDivElement>(null);

  function updatePet(key: number, patch: Partial<PetDraft>) {
    setPets((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    if (patch.name !== undefined) clearError(`pet-name-${key}`);
    if (patch.birthDate !== undefined) clearError(`pet-birth-${key}`);
  }

  function clearError(id: string) {
    setFieldErrors((f) => withoutError(f, id));
  }

  // S2: todos los campos a la vez (mismas reglas que lib/public-signup.ts).
  function checkFields(): FieldErrors {
    const checks: Record<string, string | null> = {
      "signup-name": requiredProblem(name, "Escribe tu nombre.", 2),
      "signup-phone": phoneProblem(phone, { required: true, label: "Tu teléfono", requiredMessage: "Tu teléfono es obligatorio." }),
      "signup-password": password ? passwordProblem(password, phone) : "Crea una contraseña para tu cuenta.",
      "signup-birthdate": pastDateProblem(birthDate, "La fecha de tu cumpleaños"),
    };
    pets.forEach((pet, i) => {
      checks[`pet-name-${pet.key}`] = requiredProblem(pet.name, `El nombre de la mascota ${i + 1} es obligatorio.`);
      checks[`pet-birth-${pet.key}`] = pastDateProblem(pet.birthDate, `El cumpleaños de la mascota ${i + 1}`);
    });
    return collectErrors(checks);
  }

  function addPet() {
    setPets((prev) => [...prev, { key: nextKey.current++, name: "", species: "PERRO", birthDate: "", allergies: "" }]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errors = checkFields();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError(errorSummary(errors));
      focusFirstError(errors, [
        "signup-name",
        "signup-phone",
        "signup-password",
        "signup-birthdate",
        ...pets.flatMap((p) => [`pet-name-${p.key}`, `pet-birth-${p.key}`]),
      ]);
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          password,
          birthDate: birthDate || null,
          whatsappOptIn,
          privacyAccepted,
          website,
          pets: pets.map((p) => ({
            name: p.name,
            species: p.species,
            birthDate: p.birthDate || null,
            allergies: p.allergies
              .split(",")
              .map((a) => a.trim())
              .filter(Boolean),
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok: boolean; cardCode?: string; error?: string } | null;
      if (data?.ok && data.cardCode) {
        router.push(`/lealtad/${data.cardCode}?nuevo=1`);
        return;
      }
      setError(data?.error ?? "No se pudo completar el registro. Intenta de nuevo.");
    } catch {
      setError("No hay conexión. Revisa tu internet e intenta de nuevo.");
    }
    setSending(false);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5">
        <PdpLabel htmlFor="signup-name">Tu nombre</PdpLabel>
        <input
          id="signup-name"
          autoComplete="name"
          maxLength={80}
          required
          value={name}
          {...invalidProps("signup-name", fieldErrors)}
          onChange={(e) => {
            setName(e.target.value);
            clearError("signup-name");
          }}
          className={pdpInput}
        />
        <PdpFieldError id="signup-name-error" live={false}>{fieldErrors["signup-name"]}</PdpFieldError>
      </div>
      <div className="flex flex-col gap-1.5">
        <PdpLabel htmlFor="signup-phone">Teléfono (WhatsApp)</PdpLabel>
        <input
          id="signup-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="10 dígitos"
          maxLength={20}
          required
          value={phone}
          {...invalidProps("signup-phone", fieldErrors, "signup-phone-hint")}
          onChange={(e) => {
            setPhone(e.target.value);
            clearError("signup-phone");
          }}
          className={pdpInput}
        />
        <PdpFieldError id="signup-phone-error" live={false}>{fieldErrors["signup-phone"]}</PdpFieldError>
        <p id="signup-phone-hint" className="text-xs text-pdp-text-2">Con él te encontramos en caja y entras a tu cuenta.</p>
      </div>
      <PasswordField
        id="signup-password"
        label="Crea una contraseña"
        autoComplete="new-password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          clearError("signup-password");
        }}
        errors={fieldErrors}
        hint="Mínimo 8 caracteres. Con tu teléfono y esta contraseña ves tu tarjeta desde cualquier celular."
      />
      <div className="flex flex-col gap-1.5">
        <PdpLabel htmlFor="signup-birthdate">Tu cumpleaños (opcional)</PdpLabel>
        <input
          id="signup-birthdate"
          type="date"
          autoComplete="bday"
          max={todayKey()}
          value={birthDate}
          {...invalidProps("signup-birthdate", fieldErrors)}
          onChange={(e) => {
            setBirthDate(e.target.value);
            clearError("signup-birthdate");
          }}
          className={pdpInput}
        />
        <PdpFieldError id="signup-birthdate-error" live={false}>{fieldErrors["signup-birthdate"]}</PdpFieldError>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">Tus mascotas (opcional)</legend>
        {pets.map((pet, i) => (
          <div key={pet.key} className="flex flex-col gap-3 rounded-pdp-panel bg-pdp-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">Mascota {i + 1}</p>
              <button
                type="button"
                className={cn(pdpSecondaryButton, "h-11 text-sm")}
                onClick={() => setPets((prev) => prev.filter((p) => p.key !== pet.key))}
              >
                Quitar
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              <PdpLabel htmlFor={`pet-name-${pet.key}`}>Nombre</PdpLabel>
              <input
                id={`pet-name-${pet.key}`}
                maxLength={60}
                value={pet.name}
                {...invalidProps(`pet-name-${pet.key}`, fieldErrors)}
                onChange={(e) => updatePet(pet.key, { name: e.target.value })}
                className={pdpInput}
              />
              <PdpFieldError id={`pet-name-${pet.key}-error`} live={false}>{fieldErrors[`pet-name-${pet.key}`]}</PdpFieldError>
            </div>
            <CategoryChips
              label={`Especie de la mascota ${i + 1}`}
              options={SPECIES_OPTIONS}
              value={pet.species}
              onChange={(species) => updatePet(pet.key, { species })}
              scroll={false}
            />
            <div className="flex flex-col gap-1.5">
              <PdpLabel htmlFor={`pet-birth-${pet.key}`}>Cumpleaños (opcional)</PdpLabel>
              <input
                id={`pet-birth-${pet.key}`}
                type="date"
                max={todayKey()}
                value={pet.birthDate}
                {...invalidProps(`pet-birth-${pet.key}`, fieldErrors)}
                onChange={(e) => updatePet(pet.key, { birthDate: e.target.value })}
                className={pdpInput}
              />
              <PdpFieldError id={`pet-birth-${pet.key}-error`} live={false}>{fieldErrors[`pet-birth-${pet.key}`]}</PdpFieldError>
            </div>
            <div className="flex flex-col gap-1.5">
              <PdpLabel htmlFor={`pet-allergies-${pet.key}`}>Alergias (opcional)</PdpLabel>
              <input
                id={`pet-allergies-${pet.key}`}
                placeholder="ej. pollo, lácteos"
                maxLength={300}
                value={pet.allergies}
                onChange={(e) => updatePet(pet.key, { allergies: e.target.value })}
                className={pdpInput}
              />
              <p className="text-xs text-pdp-text-2">Sepáralas con comas. Te avisamos si algo las contiene.</p>
            </div>
          </div>
        ))}
        {pets.length < MAX_PETS && (
          <button type="button" className={cn(pdpSecondaryButton, "h-12 w-full")} onClick={addPet}>
            + Agregar mascota
          </button>
        )}
      </fieldset>

      {/* Campo trampa para bots: fuera de la vista y del teclado. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="signup-website">No llenar</label>
        <input
          id="signup-website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 flex-shrink-0"
            checked={whatsappOptIn}
            onChange={(e) => setWhatsappOptIn(e.target.checked)}
          />
          <span>Quiero recibir por WhatsApp mi tarjeta, mis puntos y promociones.</span>
        </label>
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 flex-shrink-0"
            checked={privacyAccepted}
            onChange={(e) => setPrivacyAccepted(e.target.checked)}
          />
          <span>
            Leí y acepto el{" "}
            <Link href="/privacidad" target="_blank" className="underline underline-offset-2 hover:text-pdp-caramel-dark">
              aviso de privacidad
            </Link>
            .
          </span>
        </label>
      </div>

      {error && (
        <div ref={errorRef} tabIndex={-1} className="outline-none">
          <PdpAlert>{error}</PdpAlert>
        </div>
      )}

      <button type="submit" className={cn(pdpPrimaryButton, "h-14 w-full")} disabled={sending || !privacyAccepted}>
        {sending ? "Registrando…" : "Crear mi tarjeta"}
      </button>
      {welcomePercent > 0 && (
        <p className="text-center text-xs text-pdp-text-2">
          Tu cupón de {welcomePercent}% de bienvenida se activa en tu primera visita: solo muestra tu tarjeta en caja.
        </p>
      )}
    </form>
  );
}
