// Reglas de la contraseña de la cuenta del cliente (las usan el formulario
// en el navegador y el servidor, lib/customer-account.ts).
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export function passwordProblem(password: string, phone: string | null | undefined): string | null {
  if (password.length < PASSWORD_MIN) return `Tu contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `Tu contraseña: máximo ${PASSWORD_MAX} caracteres.`;
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits && password.replace(/\D/g, "") === digits && /^\d+$/.test(password.replace(/[\s-]/g, ""))) {
    return "No uses tu teléfono como contraseña.";
  }
  if (/^(.)\1+$/.test(password)) return "Usa una contraseña más difícil de adivinar.";
  return null;
}
