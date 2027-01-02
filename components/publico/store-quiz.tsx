"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { DOG_SIZES } from "@/lib/store-look";
import { CHEW_LEVELS } from "@/lib/store-sheet";
import {
  answersSummary,
  EMPTY_ANSWERS,
  QUIZ_BUDGETS,
  quizOptions,
  recommendProducts,
  type QuizAnswers,
  type QuizPet,
} from "@/lib/store-quiz";
import { cn } from "@/lib/utils";
import { ProductCard } from "./product-card";
import { pdpPrimaryButton, pdpSecondaryButton } from "./pdp-field";

type Step = "pet" | "size" | "chew" | "category" | "avoid" | "budget";

const chip = (active: boolean) =>
  cn(
    "flex min-h-16 w-full items-center gap-3 rounded-[20px] border-2 px-5 py-3 text-left text-[19px] font-semibold leading-6",
    active ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-bg hover:border-pdp-ink"
  );

// Quiz "¿Qué le compro?" (lib/store-quiz.ts): una pregunta a la vez; las de
// una sola respuesta avanzan solas. Solo se pregunta lo que la tienda puede
// usar: el gato si hay algo para gato, la mordida si algún producto la
// tiene, los ingredientes que de verdad aparecen.
// `pet`: ya contestó Perro o Gato en la portada (/tienda/quiz?mascota=).
export function StoreQuiz({ products, pet = null }: { products: StoreProduct[]; pet?: QuizPet | null }) {
  const options = useMemo(() => quizOptions(products), [products]);
  const [answers, setAnswers] = useState<QuizAnswers>({ ...EMPTY_ANSWERS, pet });
  const [index, setIndex] = useState(pet && options.hasCats ? 1 : 0);
  const [announce, setAnnounce] = useState("");

  const steps: Step[] = [];
  if (options.hasCats) steps.push("pet");
  if (answers.pet !== "GATO") steps.push("size");
  if (options.hasChew && answers.pet !== "GATO") steps.push("chew");
  if (options.categories.length > 1) steps.push("category");
  if (options.allergens.length > 0) steps.push("avoid");
  steps.push("budget");

  const done = index >= steps.length;
  const step = steps[index];
  const choose = (patch: Partial<QuizAnswers>) => {
    setAnswers((a) => ({ ...a, ...patch }));
    setIndex((i) => i + 1);
  };
  const restart = () => {
    setAnswers(EMPTY_ANSWERS);
    setIndex(0);
  };

  if (done) {
    const result = recommendProducts(products, answers);
    const label = (key: string) => options.allergens.find((x) => x.key === key)?.label ?? key;
    return (
      <section className="flex flex-col gap-4" aria-labelledby="quiz-resultado" data-testid="quiz-resultado">
        <div className="flex flex-col gap-1">
          <h1 id="quiz-resultado" className="text-[34px] font-bold leading-9 tracking-[-0.6px] md:text-[44px] md:leading-[48px]">
            {result.products.length ? "Te recomendamos" : "No encontramos algo así"}
          </h1>
          <p className="text-[17px] leading-6 text-pdp-text-2">{answersSummary(answers, label)}</p>
          {result.relaxedCategory && result.products.length > 0 && (
            <p className="text-[17px] leading-6">
              Ahorita no tenemos {answers.category?.toLowerCase()} que le queden; esto sí le puede gustar.
            </p>
          )}
        </div>
        {result.products.length ? (
          <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:grid-cols-3">
            {result.products.map((p, i) => (
              <ProductCard key={p.id} product={p} eager={i < 4} onAdded={setAnnounce} onFavorite={setAnnounce} />
            ))}
          </ul>
        ) : (
          <p className="text-[17px] leading-6">Prueba con otro presupuesto o quitando algún ingrediente, o mira toda la tienda.</p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" className={cn(pdpSecondaryButton, "h-14 gap-2 text-[17px]")} onClick={restart}>
            <RotateCcw className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Volver a empezar
          </button>
          <Link href="/tienda" className={cn(pdpPrimaryButton, "h-14 text-[17px]")}>
            Ver toda la tienda
          </Link>
        </div>
        <p className="sr-only" role="status">
          {announce}
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-5 rounded-[28px] bg-pdp-surface p-5 md:p-8" data-testid="quiz">
      {/* La explicación solo antes de empezar; después manda la pregunta. */}
      {index === 0 && (
        <p className="text-[17px] leading-6 text-pdp-text-2">Contesta unas preguntas y te decimos qué le puede gustar a tu mascota.</p>
      )}
      <div className="flex gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s} className={cn("h-2 flex-1 rounded-full", i <= index ? "bg-pdp-caramel" : "bg-pdp-border")} />
        ))}
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2 text-base text-pdp-text-2">
        <span>
          Pregunta {index + 1} de {steps.length}
        </span>
        {index > 0 && (
          <button type="button" className="inline-flex min-h-11 items-center gap-1 text-[17px] font-semibold text-pdp-ink" onClick={() => setIndex((i) => i - 1)}>
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Atrás
          </button>
        )}
      </div>
      {step === "pet" && (
        <Question title="¿Para quién es?">
          <Choice active={answers.pet === "PERRO"} onClick={() => choose({ pet: "PERRO" })} label="Perro" />
          <Choice active={answers.pet === "GATO"} onClick={() => choose({ pet: "GATO", size: null, chew: null })} label="Gato" />
        </Question>
      )}
      {step === "size" && (
        <Question title="¿De qué tamaño es tu perro?">
          {DOG_SIZES.map((d) => (
            <Choice key={d.value} active={answers.size === d.value} onClick={() => choose({ size: d.value })} label={d.label} />
          ))}
          <Choice active={false} onClick={() => choose({ size: null })} label="No sé / tengo varios" />
        </Question>
      )}
      {step === "chew" && (
        <Question title="¿Cómo muerde sus juguetes?">
          {CHEW_LEVELS.map((c) => (
            <Choice key={c.value} active={answers.chew === c.value} onClick={() => choose({ chew: c.value })} label={c.label} hint={c.hint} />
          ))}
          <Choice active={false} onClick={() => choose({ chew: null })} label="No sé" />
        </Question>
      )}
      {step === "category" && (
        <Question title="¿Qué estás buscando?">
          {options.categories.map((c) => (
            <Choice key={c} active={answers.category === c} onClick={() => choose({ category: c })} label={c} />
          ))}
          <Choice active={false} onClick={() => choose({ category: null })} label="Lo que sea, sorpréndeme" />
        </Question>
      )}
      {step === "avoid" && (
        <>
          <Question title="¿Hay algo que no pueda comer?" hint="Elige todos los que apliquen.">
            {options.allergens.map((x) => {
              const active = answers.avoid.includes(x.key);
              return (
                <button
                  key={x.key}
                  type="button"
                  aria-pressed={active}
                  className={chip(active)}
                  onClick={() =>
                    setAnswers((a) => ({ ...a, avoid: active ? a.avoid.filter((k) => k !== x.key) : [...a.avoid, x.key] }))
                  }
                >
                  {x.label}
                </button>
              );
            })}
          </Question>
          <button type="button" className={cn(pdpPrimaryButton, "min-h-[62px] w-full text-[19px]")} onClick={() => setIndex((i) => i + 1)}>
            {answers.avoid.length ? "Siguiente" : "Puede comer de todo"}
          </button>
        </>
      )}
      {step === "budget" && (
        <Question title="¿Cuánto quieres gastar por producto?">
          {QUIZ_BUDGETS.map((b) => (
            <Choice key={b} active={answers.budget === b} onClick={() => choose({ budget: b })} label={`Hasta $${b}`} />
          ))}
          <Choice active={false} onClick={() => choose({ budget: null })} label="Sin límite" />
        </Question>
      )}
    </section>
  );
}

function Question({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col">
      <legend>
        <h1 className="text-balance text-[34px] font-bold leading-[1.08] tracking-[-0.6px] md:text-[44px]">{title}</h1>
      </legend>
      {hint && <p className="mt-2 text-[17px] leading-6 text-pdp-text-2">{hint}</p>}
      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Choice({ label, hint, active, onClick }: { label: string; hint?: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} className={cn(chip(active), hint && "!flex-col !items-start !gap-0.5")} onClick={onClick}>
      <span>{label}</span>
      {hint && <span className={cn("text-base font-normal", active ? "text-pdp-ink" : "text-pdp-text-2")}>{hint}</span>}
    </button>
  );
}
