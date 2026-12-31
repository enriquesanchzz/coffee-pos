import "server-only";
import { NextResponse } from "next/server";

// Rutas JSON de la puerta pública (registro, cuenta del cliente): cuerpo
// chico, JSON de objeto, y errores esperados como { ok: false, error }.
export async function readJsonObject(request: Request, maxBytes = 8_000): Promise<Record<string, unknown> | NextResponse> {
  const raw = await request.text();
  if (raw.length > maxBytes) return NextResponse.json({ ok: false, error: "La solicitud es demasiado grande." }, { status: 413 });
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  }
}

export function jsonError(error: string, status = 400, data: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error, ...data }, { status, headers: { "Cache-Control": "no-store" } });
}

export function jsonOk(data: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
}
