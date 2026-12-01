import "server-only";
import { randomInt } from "node:crypto";

// Código de la tarjeta de empleado (Employee.badgeCode): "E-" + 10
// caracteres sin ambiguos (sin 0/O, 1/I/L). ~50 bits de azar: no se
// adivina, y no tiene relación con el PIN. Ver looksLikeBadgeCode en
// lib/session.ts (el login lo reconoce por el prefijo).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateBadgeCode() {
  let code = "";
  for (let i = 0; i < 10; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `E-${code}`;
}
