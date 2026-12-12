import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/settings";
import { hashLinkToken } from "@/lib/customer-account";
import { StoreShell } from "@/components/publico/store-shell";
import { SetPasswordForm } from "@/components/publico/account-forms";
import { pdpPrimaryButton } from "@/components/publico/pdp-field";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Crea tu contraseña", robots: { index: false }, referrer: "no-referrer" };

type Search = Promise<{ link?: string | string[]; tarjeta?: string | string[] }>;

// Crear contraseña con el link de un solo uso que manda caja (?link=) o, la
// primera vez, desde la tarjeta (?tarjeta=). Aquí solo se revisa para
// mostrar el mensaje correcto; la API vuelve a validar todo.
export default async function ContrasenaPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const link = typeof params.link === "string" ? params.link : null;
  const tarjeta = typeof params.tarjeta === "string" ? params.tarjeta : null;
  const settings = await getBusinessSettings();

  let state: { ok: true; name: string; phone: string | null; source: { link: string } | { tarjeta: string } } | { ok: false; message: string };
  if (link && /^[A-Za-z0-9_-]{20,80}$/.test(link)) {
    const row = await prisma.customerPasswordLink.findUnique({
      where: { tokenHash: hashLinkToken(link) },
      select: { usedAt: true, expiresAt: true, customer: { select: { name: true, phone: true } } },
    });
    state =
      row && !row.usedAt && row.expiresAt > new Date()
        ? { ok: true, name: row.customer.name, phone: row.customer.phone, source: { link } }
        : { ok: false, message: "Este link ya no sirve (se usó o venció). Pídenos uno nuevo en caja o por WhatsApp." };
  } else if (tarjeta && /^[A-Za-z0-9_-]{1,40}$/.test(tarjeta)) {
    const card = await prisma.loyaltyCard.findUnique({
      where: { code: tarjeta },
      select: { customer: { select: { name: true, phone: true, passwordHash: true } } },
    });
    state = !card
      ? { ok: false, message: "No encontramos tu tarjeta." }
      : card.customer.passwordHash
        ? { ok: false, message: "Tu cuenta ya tiene contraseña. Entra con ella; si la olvidaste, pídenos en caja un link para cambiarla." }
        : !card.customer.phone
          ? { ok: false, message: "Tu tarjeta no tiene teléfono. Pídelo en caja para crear tu cuenta." }
          : { ok: true, name: card.customer.name, phone: card.customer.phone, source: { tarjeta } };
  } else {
    state = { ok: false, message: "Este link no es válido. Pídenos uno nuevo en caja o por WhatsApp." };
  }

  return (
    <StoreShell settings={settings} wide={false}>
      <div className="mb-6 mt-4">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">Crea tu contraseña</h1>
        {state.ok && (
          <p className="mt-1 text-sm text-pdp-text-2">
            Hola, {state.name.split(" ")[0]}. Con tu teléfono y esta contraseña entras a tu cuenta desde cualquier celular.
          </p>
        )}
      </div>
      {state.ok ? (
        <SetPasswordForm phone={state.phone} source={state.source} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="rounded-[18px] bg-pdp-surface p-4 text-sm">{state.message}</p>
          <Link href="/cuenta/entrar" className={cn(pdpPrimaryButton, "h-12")}>
            Ir a entrar
          </Link>
        </div>
      )}
    </StoreShell>
  );
}
