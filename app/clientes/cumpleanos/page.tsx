import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getUpcomingBirthdays, type UpcomingBirthday } from "@/lib/birthdays";
import { getBusinessSettings } from "@/lib/settings";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { AutoNote, SectionTitle } from "@/components/clientes/result-cards";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { toWhatsAppNumber } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { WHATSAPP_STATUS_LABELS } from "@/lib/whatsapp-templates";

export const metadata: Metadata = { title: "Cumpleaños" };

const SPECIES_EMOJI = { PERRO: "🐶", GATO: "🐱", OTRO: "🐾" } as const;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function dayLabel(b: UpcomingBirthday) {
  const [, m, d] = b.day.split("-").map(Number);
  const date = `${d} ${MONTHS[m - 1]}`;
  if (b.daysAway === 0) return `Hoy · ${date}`;
  if (b.daysAway === 1) return `Mañana · ${date}`;
  if (b.daysAway < 0) return `Fue el ${date}`;
  return `En ${b.daysAway} días · ${date}`;
}

// Mensaje de felicitación con el código del cupón, listo para mandarse
// desde el WhatsApp del negocio (mientras no haya envío automático).
function birthdayMessage(b: UpcomingBirthday, businessName: string) {
  const firstName = b.customerName.split(" ")[0];
  const greeting =
    b.kind === "CLIENTE"
      ? `¡Feliz cumpleaños, ${firstName}! 🎂`
      : `¡Hola, ${firstName}! ${b.daysAway > 0 ? `Se acerca el cumpleaños de ${b.name}` : `Feliz cumpleaños a ${b.name}`} 🐾🎂`;
  const lines = [greeting];
  if (b.coupon?.status === "disponible") {
    const until = b.coupon.expiresAt ? `, válido hasta el ${formatDate(b.coupon.expiresAt)}` : "";
    lines.push(
      `En ${businessName} ${b.kind === "CLIENTE" ? "te regalamos" : "le regalamos"} ${b.coupon.label.split(" · ")[0]} con el código ${b.coupon.code}${until}.`
    );
  } else {
    lines.push(`Te mandamos un abrazo de parte de ${businessName}.`);
  }
  return lines.join(" ");
}

export default async function CumpleanosPage() {
  const employee = await requireAdminPage("/clientes/cumpleanos");

  const [birthdays, settings, whatsapp] = await Promise.all([getUpcomingBirthdays(30), getBusinessSettings(), getWhatsAppConfig()]);
  const autoBirthdays = isWhatsAppReady(whatsapp) && whatsapp.sendBirthdays;
  // Felicitaciones que ya salieron solas (lib/whatsapp-notify.ts).
  const sentByKey = new Map(
    (
      await prisma.whatsAppMessage.findMany({
        where: { dedupeKey: { in: birthdays.map((b) => `cumple:${b.key}`) } },
        select: { dedupeKey: true, status: true },
      })
    ).map((m) => [m.dedupeKey.slice("cumple:".length), m.status])
  );
  const couponsOn = settings.birthdayCustomerPercent > 0 || settings.birthdayPetPercent > 0;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="flex flex-col gap-5 px-4 pb-6 pt-3 md:px-6">
          {autoBirthdays && (
            <AutoNote>WhatsApp automático encendido: la felicitación con su cupón sale sola el día que se entrega, a quienes aceptaron recibir mensajes.</AutoNote>
          )}
          {!couponsOn && (
            <p className="rounded-2xl bg-card px-4 py-3 text-base">
              Los cupones de cumpleaños están apagados:{" "}
              <Link href="/clientes/lealtad" className="underline underline-offset-4">
                actívalos en Clientes → Lealtad
              </Link>
              .
            </p>
          )}
          <section aria-label="Cumpleaños" className="flex flex-col gap-3">
            <SectionTitle note={couponsOn ? "En los próximos 30 días. El cupón se entrega solo ese día y aparece en caja al elegir al cliente." : "En los próximos 30 días."}>
              {birthdays.length} cumpleaños
            </SectionTitle>
            {birthdays.length === 0 && (
              <p className="rounded-2xl bg-card p-4 text-base text-muted-foreground">Nadie cumple años pronto. Las fechas se capturan en la ficha del cliente y de cada mascota.</p>
            )}
            <ul className="grid items-stretch gap-3 lg:grid-cols-2">
              {birthdays.map((b) => {
                const digits = b.phone ? toWhatsAppNumber(b.phone) : null;
                const message = birthdayMessage(b, settings.businessName);
                const autoStatus = sentByKey.get(b.key);
                const sent = autoStatus && autoStatus !== "FALLIDO";
                return (
                  <li key={b.key} data-testid="cumple-row" className="flex flex-col gap-3 rounded-2xl bg-card p-4">
                    <div className="break-words">
                      <p className="text-base font-semibold">
                        {b.kind === "MASCOTA" ? `${SPECIES_EMOJI[b.species ?? "OTRO"]} ${b.name}` : `🎂 ${b.name}`}
                        {b.turning !== null && <span className="font-normal text-muted-foreground"> · cumple {b.turning}</span>}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {dayLabel(b)}
                        {b.kind === "MASCOTA" ? " · de " : " · "}
                        <Link href={`/clientes/${b.customerId}`} className="underline underline-offset-2">
                          {b.kind === "MASCOTA" ? b.customerName : "ver perfil"}
                        </Link>
                      </p>
                      {b.coupon && (
                        <p className="text-sm">
                          {b.coupon.label} · {b.coupon.code} · {b.coupon.status}
                        </p>
                      )}
                    </div>
                    {digits && !sent && <p className="break-words rounded-2xl rounded-tl-sm bg-success-muted px-4 py-3 text-base">{message}</p>}
                    <div className="mt-auto flex min-h-11 items-center justify-end">
                      {sent ? (
                        <span className="text-sm">WhatsApp {WHATSAPP_STATUS_LABELS[autoStatus]}</span>
                      ) : digits ? (
                        <a
                          href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonVariants({ className: "min-h-11 text-base" })}
                        >
                          Felicitar por WhatsApp
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">Sin teléfono</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
