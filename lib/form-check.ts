import { normalizeEmail, normalizePhoneMx } from "./validation";

// Validación en el navegador de los formularios de captura (auditoría del
// sistema S2): se revisan TODOS los campos a la vez, cada error va bajo su
// campo (aria-invalid + aria-describedby), el foco va al primero y arriba
// del botón sale un mensaje general con role=alert. El servidor sigue
// validando igual (mismos mensajes que lib/validation.ts).

export type FieldErrors = Record<string, string>;

export function requiredProblem(value: string, message: string, minLength = 1): string | null {
  return value.trim().length < minLength ? message : null;
}

export function phoneProblem(value: string, { required, label = "El teléfono", requiredMessage }: { required: boolean; label?: string; requiredMessage?: string }): string | null {
  if (!value.trim()) return required ? (requiredMessage ?? `${label} es obligatorio.`) : null;
  try {
    normalizePhoneMx(value, label);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : `Revisa ${label.toLowerCase()}.`;
  }
}

// Teléfono de México mientras se escribe: "Faltan 3 dígitos" (null = vacío o completo).
export function missingPhoneDigits(value: string): string | null {
  const digits = value.replace(/\D/g, "").length;
  if (digits === 0 || digits >= 10) return null;
  return digits === 9 ? "Falta 1 dígito" : `Faltan ${10 - digits} dígitos`;
}

// "5512345678" → "551 234 5678". Un número pegado o autollenado con lada de
// país (52 o 521) se queda en sus 10 dígitos.
export function formatPhoneInput(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("52")) digits = digits.slice(-10);
  digits = digits.slice(0, 10);
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join(" ");
}

export function emailProblem(value: string): string | null {
  try {
    normalizeEmail(value);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "El email no es válido.";
  }
}

// Fecha del día en el navegador, "YYYY-MM-DD" (para max= de los campos de
// fecha: un cumpleaños no puede ser futuro — S8).
export function todayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function pastDateProblem(value: string, label: string, today = todayKey()): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${label} no es válida.`;
  if (value > today) return `${label} no puede ser futura.`;
  return null;
}

// Quita los null: solo quedan los campos con problema.
export function collectErrors(checks: Record<string, string | null>): FieldErrors {
  return Object.fromEntries(Object.entries(checks).filter((entry): entry is [string, string] => entry[1] !== null));
}

export function errorSummary(errors: FieldErrors): string {
  const n = Object.keys(errors).length;
  return n === 1 ? "Revisa el campo marcado." : `Revisa los ${n} campos marcados.`;
}

// Enfoca el primer campo con error, en el orden del formulario.
export function focusFirstError(errors: FieldErrors, order: string[]) {
  const first = order.find((id) => errors[id]);
  if (first) requestAnimationFrame(() => document.getElementById(first)?.focus());
}

// Atributos para el campo: aria-invalid y aria-describedby al <FieldError id={`${id}-error`}>.
export function invalidProps(id: string, errors: FieldErrors, describedBy?: string) {
  const ids = [errors[id] ? `${id}-error` : null, describedBy ?? null].filter(Boolean).join(" ");
  return {
    "aria-invalid": errors[id] ? (true as const) : undefined,
    "aria-describedby": ids || undefined,
  };
}

// Al corregir un campo se le quita su error (los demás siguen marcados).
export function withoutError(errors: FieldErrors, id: string): FieldErrors {
  if (!errors[id]) return errors;
  const next = { ...errors };
  delete next[id];
  return next;
}
