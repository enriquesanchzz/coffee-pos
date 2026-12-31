import type { Metadata } from "next";
import { PAY_WINDOW_MINUTES } from "@/lib/online-payments-shared";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getBusinessSettings } from "@/lib/settings";
import { formatCurrency, toWhatsAppNumber } from "@/lib/utils";
import { TERMS_UPDATED } from "@/lib/legal";
import { ChevronDown } from "lucide-react";
import { StoreShell } from "@/components/publico/store-shell";
import { PageTitle, storeHomeHref } from "@/components/publico/page-title";
import { OpenHashSection } from "@/components/publico/open-hash-section";
import { getLoyaltyInfo } from "@/lib/loyalty-info";
import { normalizePublicUnits } from "@/lib/public-business";
import { PROGRAM_LABELS } from "@/lib/loyalty-points";
import { displayPhone, payOptionsPhrase, paymentMethodsPhrase, publicAddress, termsFacts } from "@/lib/store-text";
import { cn } from "@/lib/utils";

// Términos de compra, cambios y devoluciones de la tienda (decisión del
// negocio: cambios dentro de los días de la configuración; ropa de segunda mano sin cambios;
// defecto de fábrica con reembolso). BORRADOR: revisar con contador o
// abogado. Cambiar TERMS_UPDATED (lib/legal.ts) al modificar el texto.
export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return {
    title: { absolute: `Términos, cambios y devoluciones · ${publicSiteName}` },
    description: `Cómo comprar en ${publicSiteName}: precios, entregas, pagos, cambios y devoluciones.`,
  };
}

const FACT_COLORS = ["bg-pdp-tint-2", "bg-pdp-tint-3", "bg-pdp-tint-1", "bg-pdp-tint-5"];

export default async function TerminosPage() {
  const [settings, onlinePayment] = await Promise.all([getBusinessSettings(), isOnlinePaymentReady()]);
  const loyalty = await getLoyaltyInfo(settings);
  const responsable = settings.razonSocial ?? settings.publicSiteName;
  const domicilio = publicAddress(settings);
  const days = settings.storeReturnDays;
  const daysText = `${days} ${days === 1 ? "día natural" : "días naturales"}`;
  // Cada número con su etiqueta y su enlace (WhatsApp → wa.me, teléfono → tel:).
  const link = "underline underline-offset-2 hover:text-pdp-caramel-dark";
  const contacto = [
    settings.whatsappPhone && (
      <span key="wa">
        WhatsApp{" "}
        <a href={`https://wa.me/${toWhatsAppNumber(settings.whatsappPhone)}`} target="_blank" rel="noopener noreferrer" className={link}>
          {displayPhone(settings.whatsappPhone)}
        </a>
      </span>
    ),
    settings.phone && (
      <span key="tel">
        teléfono{" "}
        <a href={`tel:${settings.phone.replace(/\D/g, "")}`} className={link}>
          {displayPhone(settings.phone)}
        </a>
      </span>
    ),
    settings.publicEmail && (
      <a key="mail" href={`mailto:${settings.publicEmail}`} className={link}>
        {settings.publicEmail}
      </a>
    ),
  ].filter(Boolean);

  return (
    <StoreShell settings={settings} wide={false} mainClassName="max-w-[760px] px-4">
      <OpenHashSection />
      <article className="flex flex-col gap-4">
        <PageTitle fallbackHref={storeHomeHref(settings)}>Términos, cambios y devoluciones</PageTitle>

        {/* Lo que más se pregunta, de la configuración. */}
        <ul aria-label="Lo principal" className="grid grid-cols-2 gap-2.5">
          {termsFacts(settings, onlinePayment).map((f, i) => (
            <li key={f.big} className={cn("flex flex-col gap-1 rounded-[24px] p-[18px] text-[17px] leading-[21px]", FACT_COLORS[i % FACT_COLORS.length])}>
              <strong className="text-[clamp(25px,8vw,32px)] font-bold leading-[34px] tracking-[-0.6px]">{f.big}</strong>
              {f.small}
            </li>
          ))}
        </ul>

        <p className="px-0.5">
          Estas condiciones aplican a las compras en la tienda en línea de <strong>{settings.publicSiteName}</strong>
          {responsable !== settings.publicSiteName ? ` (${responsable})` : ""}
          {domicilio ? `, con domicilio en ${domicilio}` : ""}.
          {contacto.length > 0 && (
            <>
              {" "}Contacto:{" "}
              {contacto.map((c, i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  {c}
                </span>
              ))}
              .
            </>
          )}
        </p>

        <div className="border-t border-pdp-border">
          <Section title="Precios y existencias">
            <p>
              Los precios están en pesos mexicanos e incluyen IVA. Las existencias se confirman al recibir tu pedido; si
              algo se agotó, te avisamos antes de prepararlo y no se te cobra{onlinePayment ? " (o te reembolsamos si ya pagaste)" : ""}.
            </p>
          </Section>
          <Section title="Pedidos, entrega y pago">
            <ul className="list-disc pl-5">
              {settings.storePickupEnabled && <li>Recoger en tienda: te avisamos por WhatsApp cuando esté listo.</li>}
              {settings.storeDeliveryEnabled && (
                <li>
                  Envío a domicilio
                  {settings.deliveryZones.length === 1
                    ? ` en ${settings.deliveryZones[0].name}: ${formatCurrency(settings.deliveryZones[0].fee)}${
                        settings.deliveryZones[0].freeFrom !== null
                          ? `; gratis en compras desde ${formatCurrency(settings.deliveryZones[0].freeFrom)}`
                          : ""
                      }`
                    : `, según tu zona: ${settings.deliveryZones
                        .map(
                          (z) =>
                            `${z.name} ${formatCurrency(z.fee)}${z.freeFrom !== null ? ` (gratis desde ${formatCurrency(z.freeFrom)})` : ""}`
                        )
                        .join(", ")}`}
                  .
                </li>
              )}
              <li>
                Pagas {payOptionsPhrase(settings, onlinePayment)}
                {settings.storePaymentMethods.length > 0
                  ? `${onlinePayment ? "; en persona aceptamos" : ":"} ${paymentMethodsPhrase(settings.storePaymentMethods)}`
                  : ""}
                .{!onlinePayment && " No cobramos nada en línea."}
              </li>
              {onlinePayment && (
                <li>
                  El pago en línea es con tarjeta, en la página de Clip: nosotros no recibimos los datos de tu tarjeta. Tienes{" "}
                  {PAY_WINDOW_MINUTES} minutos para pagar; si no se completa, el pedido se cancela y no se te cobra. Si se cancela un pedido ya
                  pagado, te reembolsamos a la misma tarjeta.
                </li>
              )}
              <li>Puedes cancelar tu pedido sin costo antes de recibirlo; escríbenos por WhatsApp.</li>
            </ul>
          </Section>
          <Section title={`Cambios (${days} ${days === 1 ? "día" : "días"})`}>
            <p>
              Puedes cambiar un producto por otro dentro de los <strong>{daysText}</strong> siguientes a tu compra,
              presentando tu ticket o el folio de tu pedido, siempre que esté sin uso, completo y en su empaque original.
              Si el producto nuevo cuesta más, pagas la diferencia; si cuesta menos, te damos la diferencia en un cupón.
            </p>
          </Section>
          <Section title="Ropa de segunda mano">
            <p>
              Es pieza única y se vende en el estado que se describe y se ve en sus fotos:{" "}
              <strong>no tiene cambios ni devoluciones</strong>. Revísala{" "}
              {settings.storePickupEnabled && settings.storeDeliveryEnabled
                ? "al recogerla o al recibirla"
                : settings.storePickupEnabled
                  ? "al recogerla"
                  : "al recibirla"}
              ; si no corresponde a
              lo publicado, no la aceptes y no pagas.
            </p>
          </Section>
          <Section title="Defectos de fábrica">
            <p>
              Si un producto llega dañado o con defecto de fábrica, avísanos dentro de los {days} días siguientes con fotos y
              tu ticket o folio: te lo cambiamos o te devolvemos tu dinero, como prefieras.
            </p>
          </Section>
          <Section title="Juguetes y seguridad">
            <p>
              Elige el tamaño adecuado para tu mascota y supervísala mientras juega. Retira el juguete si se rompe o se
              desgasta.
            </p>
          </Section>
          <LoyaltyTerms settings={settings} info={loyalty} />
          <Section title="Tus derechos">
            <p>
              Nada de lo anterior limita tus derechos conforme a la Ley Federal de Protección al Consumidor. Si tienes una
              queja, escríbenos primero; también puedes acudir a la Procuraduría Federal del Consumidor (Profeco).
            </p>
          </Section>
        </div>
        <p className="px-0.5 text-base text-pdp-text-2">Última actualización: {TERMS_UPDATED}.</p>
      </article>
    </StoreShell>
  );
}

// Reglas del programa de lealtad, con los valores de Configuración → Lealtad
// (lib/loyalty-info.ts y settings.loyaltyRedeem): no promete nada que no esté
// configurado. El ancla #lealtad la usan la tarjeta, el registro y Mi cuenta.
function LoyaltyTerms({
  settings,
  info,
}: {
  settings: Awaited<ReturnType<typeof getBusinessSettings>>;
  info: Awaited<ReturnType<typeof getLoyaltyInfo>>;
}) {
  const { pointValue, rules } = settings.loyaltyRedeem;
  const units = normalizePublicUnits(settings.publicBusinessUnits);
  const earning = info.earn.filter((e) => e.sentence);
  const redeemable = units.filter((u) => rules[u].enabled);
  const where = (label: string) => (info.multiBusiness ? `${label}: ` : "");
  const welcomeDays = settings.welcomeCouponValidDays;
  const birthdayDays = settings.birthdayCouponValidDays;
  const hasTiers = info.ladders.some((l) => l.tiers.some((t) => t.reward));
  const pointsDays = settings.loyaltyPointsValidDays;
  // La tienda en línea solo vende Pet Shop (lib/online-store.ts).
  const online = redeemable.includes("PET_SHOP");

  return (
    <Section title="Programa de lealtad" id="lealtad">
      <p>Registrarte en el programa es gratis. Te identificamos con tu teléfono o tu tarjeta digital.</p>

      {earning.length > 0 && (
        <>
          <h3 className="font-semibold">Cómo ganas puntos</h3>
          <ul className="list-disc pl-5">
            {earning.map((e) => (
              <li key={e.business}>
                {where(e.business)}
                {e.sentence} {e.example}
              </li>
            ))}
            <li>
              Ganas puntos por lo que pagas de tu bolsa: no por la parte que pagas con puntos ni por el descuento de un cupón.
              Algunos productos dan menos puntos o ninguno.
            </li>
            {info.multiBusiness && !info.shared && <li>Los puntos de cada negocio se usan solo en ese negocio.</li>}
          </ul>
        </>
      )}

      {redeemable.length > 0 && (
        <>
          <h3 className="font-semibold">Cómo usas tus puntos</h3>
          <ul className="list-disc pl-5">
            <li>
              Cada punto vale {formatCurrency(pointValue)}. Lo usas como descuento al pagar en caja
              {online ? `${info.multiBusiness ? " y, los de Pet Shop," : " y"} en la tienda en línea, entrando a tu cuenta` : ""}.
            </li>
            {redeemable.map((u) => {
              const r = rules[u];
              return (
                <li key={u}>
                  {where(PROGRAM_LABELS[u])}
                  {r.minPurchase > 0 ? `en compras desde ${formatCurrency(r.minPurchase)}, ` : ""}
                  hasta el {r.maxPercent}% de la compra
                  {r.maxAmount > 0 ? ` y hasta ${formatCurrency(r.maxAmount)} por compra` : ""}.
                </li>
              );
            })}
            <li>
              {pointsDays > 0
                ? `Los puntos que no uses se quedan en tu saldo ${pointsDays} ${pointsDays === 1 ? "día" : "días"} desde que los ganas; después vencen. Siempre se usan primero los más antiguos.`
                : "Los puntos que no uses se quedan en tu saldo para la próxima compra."}
            </li>
            {online && (
              <li>
                En la tienda en línea los puntos se apartan al hacer tu pedido. Si el pedido se cancela o no se paga, te los
                regresamos; si al entregarlo cambia lo que llevas, se ajustan con los mismos topes.
              </li>
            )}
            <li>No se usan en productos con promoción ni en productos excluidos del programa.</li>
            <li>En una misma compra usas puntos o un cupón, no los dos; y solo un cupón por compra.</li>
            <li>Los puntos no son dinero: no se cambian por efectivo ni se pasan a otra persona.</li>
          </ul>
        </>
      )}

      <h3 className="font-semibold">Cupones</h3>
      <ul className="list-disc pl-5">
        {info.welcome && (
          <li>
            Bienvenida: un cupón de {info.welcome}
            {info.welcomeMinPurchase > 0 ? ` en compras desde ${formatCurrency(info.welcomeMinPurchase)}` : ""}, una sola vez por
            cliente. Se activa al darte de alta en la tienda o, si te registraste en línea, cuando confirmamos tu teléfono en la tienda
            {welcomeDays ? `; desde ese día tienes ${welcomeDays} ${welcomeDays === 1 ? "día" : "días"} para usarlo` : ""}.
          </li>
        )}
        {hasTiers && (
          <li>
            Niveles: al llegar a cada nivel recibes su premio una vez
            {info.restartsAtTop ? "; al pasar el último nivel vuelves a empezar y puedes ganarlos de nuevo" : ""}:{" "}
            {info.ladders
              .flatMap((l) =>
                l.tiers
                  .filter((t) => t.reward)
                  .map((t) => `${t.name} (${t.points} pts): ${t.reward}${l.label && !t.reward?.includes(l.label) ? ` en ${l.label}` : ""}`)
              )
              .join("; ")}
            . Los premios en pesos piden la misma compra mínima que pagar con puntos en su negocio.
          </li>
        )}
        {(info.birthdayCustomer || info.birthdayPet) && (
          <li>
            Cumpleaños: {info.birthdayCustomer ? `${info.birthdayCustomer} de descuento por el tuyo` : ""}
            {info.birthdayCustomer && info.birthdayPet ? " y " : ""}
            {info.birthdayPet ? `${info.birthdayPet} por el de cada mascota registrada` : ""}. Te lo damos{" "}
            {settings.birthdayLeadDays > 0 ? `${settings.birthdayLeadDays} días antes` : "el día"} y tienes {birthdayDays}{" "}
            {birthdayDays === 1 ? "día" : "días"} para usarlo.
          </li>
        )}
        <li>Cada cupón se usa una sola vez; si vence sin usarse, no se repone.</li>
      </ul>

      <h3 className="font-semibold">Cancelaciones y cambios</h3>
      <p>
        Si se cancela una compra, se quitan los puntos que te dio y te regresamos los que usaste en ella. Si devuelves parte de una compra,
        se quitan los puntos de lo devuelto (el reembolso ya descuenta lo que pagaste con puntos). Podemos corregir puntos dados por
        error.
      </p>
      <p>
        Podemos cambiar las reglas, los niveles y los premios del programa; los cambios valen desde que se publican aquí y no quitan los
        puntos ni los cupones que ya tienes.
      </p>
    </Section>
  );
}

// Sección plegada. El texto siempre va en el HTML: se puede buscar y leer sin
// JavaScript.
function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <details id={id} className="group scroll-mt-24 border-b border-pdp-border">
      <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-3 px-0.5 py-2 [&::-webkit-details-marker]:hidden">
        <h2 className="text-lg font-semibold leading-6">{title}</h2>
        <ChevronDown
          className="h-5 w-5 flex-shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          strokeWidth={2}
          aria-hidden="true"
        />
      </summary>
      <div className="flex flex-col gap-3 px-0.5 pb-4">{children}</div>
    </details>
  );
}
