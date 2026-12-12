"use client";

import { useEffect, useState } from "react";

// "Agregar a pantalla de inicio" de la tarjeta de lealtad: la alternativa
// gratis a Apple/Google Wallet. Con el manifiesto de la tarjeta
// (app/lealtad/[code]/manifest.webmanifest) queda un ícono que abre
// directo en el QR. Android/Chrome ofrece el botón de instalar; en iPhone
// no hay botón posible, solo las instrucciones del menú Compartir.
// No se muestra si ya se abrió desde el ícono ni en computadora.

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Platform = "ios" | "android" | null;

const DISMISS_KEY = "tarjeta-pantalla-inicio-oculto";
// La tienda usa este código para que "Mi tarjeta" abra la tarjeta del
// cliente en este celular (components/publico/store-nav.tsx).
export const CARD_CODE_KEY = "pata-de-perro-tarjeta";

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return null;
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallCardHint({ code, highlight = false }: { code: string; highlight?: boolean }) {
  const [platform, setPlatform] = useState<Platform>(null);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [hidden, setHidden] = useState(true);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CARD_CODE_KEY, code);
    } catch {}
  }, [code]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/lealtad/sw.js", { scope: "/lealtad/" }).catch(() => {});
    }
    if (isStandalone()) return;
    const p = detectPlatform();
    setPlatform(p);
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    setHidden(!p || (dismissed && !highlight));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [highlight]);

  if (hidden || !platform) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setHidden(true);
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setInstalled(true);
  }

  return (
    <div
      data-testid="instalar-tarjeta"
      className="mb-4 rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"
    >
      {installed ? (
        <p className="font-semibold">¡Listo! Ya tienes tu tarjeta en la pantalla de inicio.</p>
      ) : (
        <>
          <p className="font-semibold">📲 Ten tu tarjeta a la mano</p>
          <p className="text-muted-foreground">
            Agrégala a la pantalla de inicio de tu celular: queda como una app y abre directo en tu QR, aunque no
            tengas datos.
          </p>
          {platform === "ios" ? (
            <ol className="mt-2 list-decimal pl-5 text-muted-foreground">
              <li>
                Toca <span className="font-medium text-foreground">Compartir</span> (el cuadro con la flecha ↑) en
                Safari.
              </li>
              <li>
                Elige <span className="font-medium text-foreground">Agregar a pantalla de inicio</span> y luego{" "}
                <span className="font-medium text-foreground">Agregar</span>.
              </li>
            </ol>
          ) : prompt ? (
            <button
              type="button"
              onClick={install}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground"
            >
              Agregar a mi pantalla de inicio
            </button>
          ) : (
            <ol className="mt-2 list-decimal pl-5 text-muted-foreground">
              <li>
                Toca el menú <span className="font-medium text-foreground">⋮</span> de tu navegador.
              </li>
              <li>
                Elige <span className="font-medium text-foreground">Agregar a pantalla de inicio</span> (o{" "}
                <span className="font-medium text-foreground">Instalar app</span>).
              </li>
            </ol>
          )}
          <button
            type="button"
            onClick={dismiss}
            className="mt-2 inline-flex min-h-11 items-center text-xs text-muted-foreground underline"
          >
            Ahora no
          </button>
        </>
      )}
    </div>
  );
}

// En /registro: quien ya tiene tarjeta no tiene cómo volver a verla (no
// hay búsqueda por teléfono, a propósito: cualquiera podría ver la tarjeta
// de otro). Si en este celular ya se abrió, se ofrece el link directo.
export function ExistingCardNotice() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CARD_CODE_KEY);
      if (saved && /^[A-Za-z0-9_-]{1,40}$/.test(saved)) setCode(saved);
    } catch {}
  }, []);

  return (
    <p className="rounded-[18px] bg-pdp-surface p-3 text-sm text-pdp-ink" data-testid="tarjeta-existente">
      {code ? (
        <>
          Ya tienes una tarjeta en este celular.{" "}
          <a href={`/lealtad/${code}`} className="font-medium underline underline-offset-2 hover:text-pdp-caramel-dark">
            Ver mi tarjeta
          </a>
        </>
      ) : (
        <>¿Ya tienes tarjeta? Ábrela con el link que te mandamos por WhatsApp, o pídela en caja y te la reenviamos.</>
      )}
    </p>
  );
}
