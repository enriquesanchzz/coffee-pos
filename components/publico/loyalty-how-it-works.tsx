import Link from "next/link";
import type { LoyaltyInfo } from "@/lib/loyalty-info";
import { EarnSentences, RewardGrids, rewardLadders } from "./loyalty-rewards";

// "Así crece": premios, cómo se ganan y se usan los puntos y regalos de
// cumpleaños, con la configuración real del negocio (lib/loyalty-info.ts). En
// la tarjeta; los premios son los mismos del registro (loyalty-rewards.tsx).
export function LoyaltyHowItWorks({ info, redeemText }: { info: LoyaltyInfo; redeemText: string | null }) {
  const ladders = rewardLadders(info);
  return (
    <section aria-labelledby="asi-crece" className="flex flex-col gap-3">
      <h2 id="asi-crece" className="px-1 pt-2.5 text-2xl font-bold leading-7">
        Así crece
      </h2>
      <RewardGrids ladders={ladders} compact />
      <div className="flex flex-col gap-1 px-1 text-[17px]">
        <EarnSentences info={info} />
        {redeemText && <p>{redeemText}</p>}
        {info.multiBusiness && (
          <p>
            {info.shared
              ? "Los puntos de la cafetería y del Pet Shop se suman en un solo saldo."
              : "Cada negocio lleva sus propios puntos, con la misma tarjeta y el mismo QR."}
          </p>
        )}
        {ladders.length > 0 && info.restartsAtTop && <p>Al llegar al último nivel empiezas de nuevo y vuelves a ganar los premios.</p>}
        {info.birthdayCustomer && <p>En tu cumpleaños: {info.birthdayCustomer} de descuento.</p>}
        {info.birthdayPet && <p>En el cumpleaños de cada mascota: {info.birthdayPet} de descuento.</p>}
      </div>
      <Link
        href="/terminos#lealtad"
        className="inline-flex min-h-11 items-center self-start px-1 font-semibold underline underline-offset-[3px]"
      >
        Reglas del programa
      </Link>
    </section>
  );
}
