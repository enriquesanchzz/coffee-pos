import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog } from "@/lib/online-store";
import { parseQuizPet } from "@/lib/store-quiz";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreQuiz } from "@/components/publico/store-quiz";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return {
    title: { absolute: `¿Qué le compro? · ${publicSiteName}` },
    description: `Contesta unas preguntas sobre tu mascota y te recomendamos productos de ${publicSiteName}.`,
  };
}

// Quiz "¿Qué le compro?" (lib/store-quiz.ts). Con la tienda cerrada, al
// registro, como la portada.
export default async function QuizPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { mascota } = await searchParams;
  const settings = await getBusinessSettings();
  if (!settings.storeOpen) redirect(settings.storeComingSoon ? "/tienda" : "/registro");
  const products = await getStoreCatalog();
  return (
    <StoreShell settings={settings}>
      <div className="mx-auto mt-5 flex w-full max-w-3xl flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-pdp-text-2">¿Qué le compro?</p>
          <p className="text-sm">Contesta unas preguntas y te decimos qué le puede gustar a tu mascota.</p>
        </div>
        {products.length ? <StoreQuiz products={products} pet={parseQuizPet(mascota)} /> : <p className="text-sm">Pronto tendremos productos aquí.</p>}
      </div>
    </StoreShell>
  );
}
