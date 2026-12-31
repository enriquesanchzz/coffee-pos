"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getOnlineOrderCounts as getOnlineOrderCountsAction } from "@/actions/online-orders";
import { withActionErrors } from "@/lib/action-result";
import {
  newOrdersSince,
  newOrdersToast,
  ONLINE_ORDERS_POLL_MS,
  ORDER_SOUND_STORAGE_KEY,
  titleWithCount,
  type OnlineOrderCounts,
} from "@/lib/online-orders-alert";
import { webSignupsToast } from "@/lib/web-signups-shared";
import { useToast } from "@/components/ui/toast";

const getOnlineOrderCounts = withActionErrors(getOnlineOrderCountsAction);

type OnlineOrdersContextValue = {
  // null = todavía no se consulta, o este empleado no vende.
  counts: OnlineOrderCounts | null;
  refresh: () => void;
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
};

const OnlineOrdersContext = createContext<OnlineOrdersContextValue>({
  counts: null,
  refresh: () => {},
  soundOn: false,
  setSoundOn: () => {},
});

export function useOnlineOrders() {
  return useContext(OnlineOrdersContext);
}

// Dos tonos cortos con Web Audio (sin archivo de sonido). El navegador solo
// deja sonar después de que la página recibió un toque: en caja siempre lo
// hay; si no, se queda en silencio sin error.
function playOrderChime() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const start = ctx.currentTime;
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const t = start + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
    setTimeout(() => void ctx.close(), 600);
  } catch {
    // Sin audio: el aviso visual basta.
  }
}

// Contador de pedidos en línea (y de registros por confirmar) para toda la app (sidebar, barra de sesión,
// botón del POS): un pedido nuevo se nota aunque el cajero esté en Caja o
// en otra pantalla. Ver lib/online-orders-alert.ts.
export function OnlineOrdersProvider({
  employeeId,
  enabled,
  children,
}: {
  employeeId: string;
  // Solo quien vende (VENTA_REALIZAR) atiende pedidos.
  enabled: boolean;
  children: React.ReactNode;
}) {
  const notify = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const [counts, setCounts] = useState<OnlineOrderCounts | null>(null);
  const [soundOn, setSoundOnState] = useState(false);
  const lastNuevos = useRef<number | null>(null);
  const lastAbiertos = useRef<number | null>(null);
  const lastRegistros = useRef<number | null>(null);
  const soundRef = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    try {
      const on = localStorage.getItem(ORDER_SOUND_STORAGE_KEY) === "1";
      soundRef.current = on;
      setSoundOnState(on);
    } catch {
      // Sin localStorage: sin sonido.
    }
  }, []);

  const setSoundOn = useCallback((on: boolean) => {
    soundRef.current = on;
    setSoundOnState(on);
    try {
      localStorage.setItem(ORDER_SOUND_STORAGE_KEY, on ? "1" : "0");
    } catch {
      // Solo para esta vista.
    }
    if (on) playOrderChime();
  }, []);

  const inFlight = useRef(false);
  const poll = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    inFlight.current = true;
    try {
      const next = await getOnlineOrderCounts({ employeeId });
      const arrived = newOrdersSince(lastNuevos.current, next.nuevos);
      const changed =
        lastNuevos.current !== null && (lastNuevos.current !== next.nuevos || lastAbiertos.current !== next.abiertos);
      lastNuevos.current = next.nuevos;
      lastAbiertos.current = next.abiertos;
      const signups = newOrdersSince(lastRegistros.current, next.registros);
      lastRegistros.current = next.registros;
      setCounts((prev) => (prev && prev.nuevos === next.nuevos && prev.abiertos === next.abiertos && prev.registros === next.registros ? prev : next));
      if (arrived > 0) {
        notify(newOrdersToast(arrived));
      }
      if (signups > 0) notify(webSignupsToast(signups));
      if (arrived + signups > 0 && soundRef.current) playOrderChime();
      // En Pedidos en línea, la lista se actualiza sola.
      if (changed && pathnameRef.current.startsWith("/pedidos")) router.refresh();
    } catch {
      // Sin conexión: se reintenta en la siguiente vuelta.
    } finally {
      inFlight.current = false;
    }
  }, [employeeId, enabled, notify, router]);

  useEffect(() => {
    if (!enabled) return;
    void poll();
    const timer = setInterval(poll, ONLINE_ORDERS_POLL_MS);
    function onVisible() {
      if (document.visibilityState === "visible") void poll();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [enabled, poll]);

  // "(2) Punto de Venta": se nota con el navegador en otra pestaña. Se
  // vuelve a aplicar al navegar (cada página pone su título).
  const nuevos = counts?.nuevos ?? 0;
  useEffect(() => {
    document.title = titleWithCount(document.title, nuevos);
    // Next cambia el <title> (o lo reemplaza) en cada navegación.
    const observer = new MutationObserver(() => {
      const wanted = titleWithCount(document.title, nuevos);
      if (document.title !== wanted) document.title = wanted;
    });
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [nuevos, pathname]);

  return (
    <OnlineOrdersContext.Provider value={{ counts, refresh: () => void poll(), soundOn, setSoundOn }}>
      {children}
    </OnlineOrdersContext.Provider>
  );
}
