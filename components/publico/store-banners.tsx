"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { StoreBannerView } from "@/lib/store-banners-shared";
import { cn } from "@/lib/utils";

// Carrusel de banners de la portada (Administración → Diseño de tienda).
// Pasa solo cada `seconds` segundos; se detiene con el mouse encima, con el
// foco dentro, al tocarlo o con "reducir movimiento" del sistema, y tiene
// botón de pausa. También se desliza con el dedo (scroll-snap).
export function StoreBanners({ banners, seconds }: { banners: StoreBannerView[]; seconds: number }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const many = banners.length > 1;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(media.matches);
    const onChange = () => setReduceMotion(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      const track = trackRef.current;
      if (!track) return;
      const next = (i + banners.length) % banners.length;
      track.scrollTo({ left: next * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
      setIndex(next);
    },
    [banners.length, reduceMotion]
  );

  const running = many && !paused && !hovering && !focused && !reduceMotion;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") goTo(index + 1);
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [running, seconds, index, goTo]);

  if (banners.length === 0) return null;

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Promociones"
      className="relative"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory items-center overflow-x-auto overscroll-x-contain rounded-pdp-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        onTouchStart={() => setPaused(true)}
      >
        {banners.map((b, i) => {
          const image = (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={b.imageUrl}
              alt={b.title}
              // Completo, con su propia proporción: nunca se recorta.
              className="mx-auto block h-auto max-h-[80vh] w-full rounded-pdp-card object-contain"
              loading={i === 0 ? "eager" : "lazy"}
              draggable={false}
            />
          );
          const external = b.linkUrl?.startsWith("https://");
          return (
            <div
              key={b.id}
              role="group"
              aria-roledescription="banner"
              aria-label={`${i + 1} de ${banners.length}`}
              aria-hidden={many && i !== index ? true : undefined}
              className="w-full flex-shrink-0 snap-center"
            >
              {b.linkUrl ? (
                <a
                  href={b.linkUrl}
                  tabIndex={many && i !== index ? -1 : undefined}
                  {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pdp-ink focus-visible:ring-offset-2"
                >
                  {image}
                </a>
              ) : (
                image
              )}
            </div>
          );
        })}
      </div>
      {many && (
        <div className="mt-2 flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            aria-label="Banner anterior"
            className="hidden h-11 w-11 items-center justify-center rounded-full text-pdp-ink hover:bg-pdp-surface sm:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ir al banner ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              className="inline-flex h-8 w-8 items-center justify-center"
            >
              <span className={cn("block h-2 rounded-full transition-all", i === index ? "w-5 bg-pdp-ink" : "w-2 bg-pdp-border")} />
            </button>
          ))}
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            aria-label="Banner siguiente"
            className="hidden h-11 w-11 items-center justify-center rounded-full text-pdp-ink hover:bg-pdp-surface sm:inline-flex"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          {!reduceMotion && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Reanudar banners" : "Pausar banners"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-pdp-ink hover:bg-pdp-surface"
            >
              {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
