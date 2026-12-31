import Link from "next/link";
import type { BusinessSettings } from "@/lib/settings-shared";
import { getLoyaltyInfo, type LoyaltyInfo, type LoyaltyInfoTier } from "@/lib/loyalty-info";
import { getLoyaltySummary } from "@/lib/loyalty-points";
import { getSignedInCustomer } from "@/lib/customer-account";
import { isProgramVisible } from "@/lib/public-business";
import { MAX_PETS } from "@/lib/public-signup";
import { prisma } from "@/lib/prisma";
import { contactWhatsApp } from "@/lib/store-text";
import { getAppTimeZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import { SignupForm, type ReturningCustomer } from "./signup-form";

// "domingo 4 de enero" y, si no es a medianoche, "a las 9:00".
export function launchDateLabel(launchAt: number, timeZone = getAppTimeZone()) {
  const parts = new Intl.DateTimeFormat("es-MX", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(launchAt));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = `${get("weekday")} ${get("day")} de ${get("month")}`;
  const hour = Number(get("hour"));
  const minute = get("minute");
  return hour === 0 && minute === "00" ? day : `${day} a las ${hour}:${minute}`;
}

type Settings = Pick<
  BusinessSettings,
  | "publicSiteName"
  | "publicLogoUrl"
  | "publicBusinessUnits"
  | "storeLaunchAt"
  | "storeComingSoon"
  | "storeOpen"
  | "webSignupEnabled"
  | "welcomeCouponPercent"
  | "welcomeCouponAmount"
  | "welcomeCouponMinPurchase"
  | "birthdayCustomerPercent"
  | "birthdayPetPercent"
  | "birthdayCustomerMaxDiscount"
  | "birthdayPetMaxDiscount"
  | "whatsappPhone"
  | "phone"
>;

// Quien ya tiene sesión ve su tarjeta con sus mascotas y su saldo real.
async function getReturningCustomer(settings: Settings): Promise<ReturningCustomer | null> {
  const me = await getSignedInCustomer();
  if (!me) return null;
  const [pets, programs] = await Promise.all([
    prisma.pet.findMany({ where: { customerId: me.id }, select: { name: true }, orderBy: { createdAt: "asc" } }),
    getLoyaltySummary(prisma, me.id),
  ]);
  const visible = programs.filter((p) => isProgramVisible(p.program, settings.publicBusinessUnits));
  return {
    name: me.name,
    cardCode: me.cardCode,
    pets: pets.map((p) => p.name),
    points: visible.map((p) => ({ label: visible.length > 1 ? p.label : null, points: p.points })),
  };
}

// Página de registro: la portada antes de abrir (lib/store-launch.ts) y
// /registro. Todo sale de la configuración; con la tienda ya abierta no
// lleva fecha ni cuenta regresiva.
export async function StoreComingSoon({ settings }: { settings: Settings }) {
  const [info, customer] = await Promise.all([getLoyaltyInfo(settings), getReturningCustomer(settings)]);
  const launchAt = settings.storeComingSoon ? settings.storeLaunchAt : null;
  const tiers = info.ladders.flatMap((l) => l.tiers);
  const maxPercent = Math.max(0, ...tiers.map((t) => t.rewardPercent ?? 0));
  const maxAmount = Math.max(0, ...tiers.map((t) => t.rewardAmount ?? 0));
  // Lo más que se puede ganar en un nivel, para el subtítulo.
  const topReward =
    maxPercent > 0
      ? `gana hasta ${maxPercent}% de descuento`
      : maxAmount > 0
        ? `gana cupones de hasta $${maxAmount.toLocaleString("es-MX")}`
        : null;
  const whatsapp = contactWhatsApp(settings);

  return (
    <div data-testid="pagina-registro">
      <SignupForm
        siteName={settings.publicSiteName}
        logoUrl={settings.publicLogoUrl}
        signupEnabled={settings.webSignupEnabled}
        launch={launchAt === null ? null : { at: launchAt, label: launchDateLabel(launchAt) }}
        storeOpen={settings.storeOpen}
        topReward={topReward}
        welcome={info.welcome}
        welcomeMinPurchase={info.welcomeMinPurchase}
        birthdayPetPercent={info.birthdayPetPercent}
        maxPets={MAX_PETS}
        whatsappHref={whatsapp ? `https://wa.me/${whatsapp.digits}` : null}
        customer={customer}
      >
        <Rewards info={info} />
      </SignupForm>
    </div>
  );
}

function Rewards({ info }: { info: LoyaltyInfo }) {
  // Solo se nombra el negocio si las reglas cambian de uno a otro.
  const earn = info.earn.filter((e) => e.sentence);
  const sameRule = new Set(info.earn.map((e) => e.sentence)).size === 1;
  const ladders = info.ladders
    .map((l) => ({ ...l, tiers: l.tiers.filter((t) => t.reward) }))
    .filter((l) => l.tiers.length > 0);
  const hasDiscounts = ladders.some((l) => l.tiers.some((t) => t.rewardPercent || t.rewardAmount));
  if (earn.length === 0 && ladders.length === 0) return null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-balance text-[clamp(32px,3.6vw,44px)] font-bold leading-[1.08] tracking-[-0.6px]">
          Compra y desbloquea premios
        </h2>
        {(sameRule ? earn.slice(0, 1) : earn).map((e) => (
          <p key={e.business} className="text-[19px]">
            {!sameRule && <span className="font-semibold">{e.business}: </span>}
            {e.sentence}
          </p>
        ))}
      </div>
      {ladders.map((ladder) => (
        <div key={ladder.label ?? "global"} className="flex flex-col gap-3">
          {ladder.label && <h3 className="text-xl font-semibold">{ladder.label}</h3>}
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
            {ladder.tiers.map((t, i) => (
              <Reward key={t.name} tier={t} fromEnd={ladder.tiers.length - 1 - i} index={i} />
            ))}
          </ul>
        </div>
      ))}
      {/* Texto del dueño (30/12/2026) mientras los cupones no se puedan usar
          en el carrito de la tienda. */}
      {hasDiscounts && <p className="text-[19px]">Usa tus descuentos al pagar.</p>}
      <p className="text-sm">
        <Link href="/terminos#lealtad" className="underline underline-offset-[3px]">
          Términos y condiciones del programa
        </Link>
      </p>
    </>
  );
}

// El premio mayor va en verde, el anterior en miel y los demás alternan tintes.
function Reward({ tier, index, fromEnd }: { tier: LoyaltyInfoTier; index: number; fromEnd: number }) {
  const color =
    fromEnd === 0
      ? "bg-pdp-ink text-pdp-cream"
      : fromEnd === 1
        ? "bg-pdp-honey"
        : index % 2 === 0
          ? "bg-pdp-tint-2"
          : "bg-pdp-tint-3";
  // "$200 de regalo": la cantidad en grande y el resto debajo.
  const amount = tier.rewardPercent ? null : /^(\$\d[\d,.]*)\s+(.+)$/.exec(tier.reward ?? "");
  const big = tier.rewardPercent ? `${tier.rewardPercent}%` : amount?.[1];
  const small = tier.rewardPercent
    ? tier.rewardType === "DESCUENTO_PERMANENTE"
      ? "de descuento en cada compra"
      : "de descuento"
    : amount?.[2];
  return (
    <li className={cn("flex min-w-0 flex-col gap-0.5 rounded-pdp-card px-[18px] pb-4 pt-[18px]", color)}>
      {big ? (
        <>
          <span className="text-[54px] font-bold leading-[56px] tracking-[-2px]">{big}</span>
          <span className="text-lg font-semibold leading-[23px]">{small}</span>
        </>
      ) : (
        <span className="break-words text-2xl font-bold leading-7">{tier.reward}</span>
      )}
      <span className="mt-auto pt-3.5 text-base leading-[21px]">
        Con {tier.points} {tier.points === 1 ? "punto" : "puntos"}
      </span>
    </li>
  );
}
