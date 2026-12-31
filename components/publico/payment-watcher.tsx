"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { trackStoreEvent } from "./store-analytics";
import { useStoreCart } from "./store-cart";
import { clearPendingPayment } from "./pending-payment";
import { celebrateOrder } from "./order-celebration";

const REFRESH_MS = 5_000;

// Página de un pedido con pago en línea: mientras espera el pago se actualiza
// sola (el servidor le pregunta a Clip); al pagarse vacía el carrito con que
// se hizo, una sola vez.
export function PaymentWatcher({ token, state }: { token: string; state: "esperando" | "pagado" | "cancelado" }) {
  const router = useRouter();

  useEffect(() => {
    if (state !== "esperando") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [state, router]);

  useEffect(() => {
    if (state === "esperando" || !clearPendingPayment(token) || state === "cancelado") return;
    celebrateOrder(token);
    trackStoreEvent("PEDIDO", { orderToken: token });
    const clear = () => useStoreCart.getState().clear();
    // El carrito se rehidrata en StoreNav: vaciarlo antes no serviría.
    if (useStoreCart.persist.hasHydrated()) clear();
    else {
      const unsubscribe = useStoreCart.persist.onFinishHydration(() => {
        unsubscribe();
        clear();
      });
    }
  }, [state, token]);

  return null;
}
