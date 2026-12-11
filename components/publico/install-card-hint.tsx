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

export function InstallCardHint({ highlight = false }: { highlight?: boolean }) {
  const [platform, setPlatform] = useState<Platform>(null);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [hidden, setHidden] = useState(true);
  const [installed, setInstalled] = useState(false);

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
