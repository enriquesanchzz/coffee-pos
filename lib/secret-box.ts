import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Cifrado de secretos guardados en la base: la clave TOTP de la
// verificación en dos pasos y las claves de Clip (lib/clip.ts). AES-256-GCM con una llave derivada de
// SESSION_SECRET: un respaldo de la base por sí solo no basta para generar
// códigos. Si SESSION_SECRET cambia, las claves guardadas ya no se pueden
// leer y cada administrador debe volver a activar su verificación (otro
// administrador se la quita en Empleados); las de Clip se escriben otra vez.

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET falta o es muy corto.");
  return createHash("sha256").update(`totp:${secret}`).digest();
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

// null si no se puede descifrar (otra llave, dato alterado).
export function openSecret(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
