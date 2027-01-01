"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { checkCard, checkPhone, firstNameOf, phoneDigits } from "@/lib/customer-confirm";
import type { CustomerOption } from "@/lib/customers";
import { cn } from "@/lib/utils";

export const stripButtonClass =
  "min-h-11 flex-shrink-0 whitespace-nowrap rounded-xl border border-primary bg-card px-3 text-base font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:border-foreground md:min-h-12 lg:px-4";

const OTHER_CARD = "Esa tarjeta es de otro cliente";

// "¿Es Mariana?": confirma al cliente con su celular o el QR de su tarjeta.
// Contenido de una franja (fila): texto a la izquierda, botones a la derecha.
export function CustomerConfirm({
  customer,
  active = true,
  phoneOnly = false,
  onConfirmed,
}: {
  customer: CustomerOption;
  // Falso al salir del cobro: apaga la cámara y olvida lo escrito.
  active?: boolean;
  // Registro en línea: lo que se confirma es su teléfono.
  phoneOnly?: boolean;
  onConfirmed: () => void;
}) {
  const [mode, setMode] = useState<"celular" | "qr" | null>(null);
  const [typed, setTyped] = useState("");
  const [cardError, setCardError] = useState(false);
  const firstName = firstNameOf(customer.name);
  const hasPhone = phoneDigits(customer.phone) !== null;
  const hasCard = !phoneOnly && !!customer.loyaltyCode;

  function change(next: typeof mode) {
    setMode(next);
    setTyped("");
    setCardError(false);
  }
  useEffect(() => {
    setMode(null);
    setTyped("");
    setCardError(false);
  }, [customer.id, active]);

  // El lector físico también sirve mientras se escribe el celular.
  useCardReader(active && hasCard && mode === "celular", (code) => {
    setTyped("");
    const result = checkCard(code, customer.loyaltyCode);
    if (result === "coincide") onConfirmed();
    else setCardError(result === "otro-cliente");
  });

  const wrongPhone = mode === "celular" && checkPhone(typed, customer.phone) === "no-coincide";
  const problem = cardError ? OTHER_CARD : wrongPhone ? "Ese celular no coincide" : null;
  const [title, detail] =
    mode === "celular"
      ? problem
        ? [problem, hasCard ? "Revísalo o escanea su tarjeta" : "Revísalo"]
        : [`Celular de ${firstName}`, "Pídeselo y escríbelo"]
      : [
          `¿Es ${firstName}?`,
          hasPhone && hasCard
            ? "Confirma con su celular o el QR de su tarjeta"
            : hasPhone
              ? "Confirma con su celular"
              : hasCard
                ? "Confirma con el QR de su tarjeta"
                : "No tiene celular ni tarjeta registrados",
        ];

  return (
    <>
      <div className="min-w-0 flex-1 leading-5 md:basis-full lg:basis-0" role={problem ? "alert" : undefined}>
        {/* Siempre tres renglones como mucho: la franja no crece ni empuja el teclado. */}
        <p className={cn("text-base font-semibold leading-5", mode === "celular" ? "line-clamp-3" : "truncate")}>{title}</p>
        <p className={cn("line-clamp-2 text-sm leading-5", mode === "celular" && "sr-only md:not-sr-only")}>{detail}</p>
      </div>
      {mode === "celular" ? (
        <>
          <Input
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            aria-label={`Celular de ${firstName}, 10 dígitos`}
            aria-invalid={wrongPhone || undefined}
            placeholder="10 dígitos"
            className="h-12 w-40 flex-shrink-0 rounded-xl border-2 border-primary bg-card px-3 text-lg font-semibold dark:border-foreground lg:w-52"
            value={typed}
            onChange={(e) => {
              const value = e.target.value.replace(/[^\d\s+()-]/g, "").slice(0, 20);
              setCardError(false);
              setTyped(value);
              if (checkPhone(value, customer.phone) === "coincide") onConfirmed();
            }}
            onKeyDown={(e) => {
              // Enter aquí no cobra; Esc solo cierra este campo.
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
              }
              if (e.key === "Escape") {
                e.stopPropagation();
                change(null);
              }
            }}
          />
          <button
            type="button"
            aria-label="Cancelar"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => change(null)}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          {hasPhone && (
            <button type="button" className={stripButtonClass} onClick={() => change("celular")}>
              Celular
            </button>
          )}
          {hasCard && (
            <button type="button" className={stripButtonClass} onClick={() => change("qr")}>
              Escanear QR
            </button>
          )}
        </>
      )}
      {active && mode === "qr" && (
        <CardScanDialog
          loyaltyCode={customer.loyaltyCode}
          onMatch={() => {
            change(null);
            onConfirmed();
          }}
          onClose={() => change(null)}
          onUsePhone={hasPhone ? () => change("celular") : undefined}
        />
      )}
    </>
  );
}

const CORNERS = [
  "left-6 top-6 rounded-tl-xl border-l-4 border-t-4",
  "right-6 top-6 rounded-tr-xl border-r-4 border-t-4",
  "bottom-6 left-6 rounded-bl-xl border-b-4 border-l-4",
  "bottom-6 right-6 rounded-br-xl border-b-4 border-r-4",
];

// Cámara trasera leyendo el QR de la tarjeta. No guarda imágenes; se apaga al
// leer, al cancelar y al desmontarse.
function CardScanDialog({
  loyaltyCode,
  onMatch,
  onClose,
  onUsePhone,
}: {
  loyaltyCode: string | null;
  onMatch: () => void;
  onClose: () => void;
  onUsePhone?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"abriendo" | "leyendo" | "sin-camara" | "otra">("abriendo");
  const [attempt, setAttempt] = useState(0);

  // Regresa true si ya no hay que seguir leyendo.
  function handleCode(text: string): boolean {
    const result = checkCard(text, loyaltyCode);
    if (result === "coincide") onMatch();
    if (result === "otro-cliente") setState("otra");
    return result !== "otra-cosa";
  }
  const handleCodeRef = useRef(handleCode);
  handleCodeRef.current = handleCode;
  // Lector físico: vale también si la cámara no abrió.
  useCardReader(true, (code) => void handleCode(code));

  const stopped = state === "otra";
  useEffect(() => {
    if (stopped) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const video = videoRef.current;
    function stop() {
      cancelled = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    }
    async function start() {
      try {
        // Sin HTTPS el navegador ni siquiera ofrece la cámara.
        if (!video || !navigator.mediaDevices?.getUserMedia) throw new Error("sin cámara");
        const [{ default: jsQR }, opened] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }),
        ]);
        stream = opened;
        if (cancelled) return stop();
        video.srcObject = opened;
        await video.play();
        if (cancelled) return;
        setState("leyendo");
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("sin lienzo");
        const read = () => {
          if (cancelled) return;
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight, 1));
          const width = Math.round(video.videoWidth * scale);
          const height = Math.round(video.videoHeight * scale);
          if (width > 0 && height > 0) {
            canvas.width = width;
            canvas.height = height;
            context.drawImage(video, 0, 0, width, height);
            const found = jsQR(context.getImageData(0, 0, width, height).data, width, height);
            if (found?.data && handleCodeRef.current(found.data)) return stop();
          }
          timer = setTimeout(read, 150);
        };
        read();
      } catch {
        if (cancelled) return;
        stop();
        setState("sin-camara");
      }
    }
    void start();
    return stop;
  }, [attempt, stopped]);

  return (
    // Un Enter aquí no debe llegar al cobro.
    <div className="contents" onKeyDown={(e) => e.key === "Enter" && e.stopPropagation()}>
    <Dialog open onOpenChange={(open) => !open && onClose()} title="QR de su tarjeta" className="rounded-3xl bg-card">
      <div className="flex flex-col gap-4">
        <div className="relative flex h-72 items-center justify-center overflow-hidden rounded-2xl bg-foreground text-background md:h-80">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Cámara"
            className={cn("h-full w-full object-cover", state !== "leyendo" && "invisible absolute")}
          />
          {state === "leyendo" ? (
            // Esquinas blancas en claro y en oscuro: van sobre la imagen.
            CORNERS.map((corner) => (
              <span key={corner} className={cn("pointer-events-none absolute h-10 w-10 border-white", corner)} aria-hidden="true" />
            ))
          ) : (
            <p role="status" className="px-6 text-center text-lg font-semibold">
              {state === "abriendo" ? "Abriendo la cámara…" : state === "otra" ? OTHER_CARD : "No se pudo abrir la cámara"}
            </p>
          )}
        </div>
        {state === "otra" && (
          <button
            type="button"
            className={cn(stripButtonClass, "min-h-14 w-full")}
            onClick={() => {
              setState("abriendo");
              setAttempt((n) => n + 1);
            }}
          >
            Escanear otra vez
          </button>
        )}
        {onUsePhone && (
          <button type="button" className={cn(stripButtonClass, "min-h-14 w-full")} onClick={onUsePhone}>
            Usar su celular
          </button>
        )}
      </div>
    </Dialog>
    </div>
  );
}

// Lector tipo teclado (ver use-barcode-scanner.ts, que se calla mientras haya
// un [data-lector-tarjeta] en la página): teclas seguidas y Enter.
function useCardReader(enabled: boolean, onCode: (code: string) => void) {
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  useEffect(() => {
    if (!enabled) return;
    document.body.dataset.lectorTarjeta = "true";
    let buffer = "";
    let last = 0;
    function onKeyDown(e: KeyboardEvent) {
      const now = performance.now();
      if (now - last > 60) buffer = "";
      last = now;
      if (e.key === "Enter") {
        const code = buffer;
        buffer = "";
        if (code.length < 6) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        onCodeRef.current(code);
      } else if (e.key.length === 1) buffer += e.key;
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      delete document.body.dataset.lectorTarjeta;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [enabled]);
}
