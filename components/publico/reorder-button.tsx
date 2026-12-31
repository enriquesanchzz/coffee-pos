"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cartPrimaryButton } from "./cart-parts";
import { CART_HREF } from "./store-cart-panel";
import { MAX_LINE_QUANTITY, useStoreCart } from "./store-cart";
import type { VariantInfo } from "./use-cart-items";

type OrderedItem = { variantId: string; name: string; quantity: number };

// "Volver a pedir": pone en el carrito lo que todavía hay. Si algo ya no
// está o quedan menos, lo dice aquí antes de ir al carrito.
export function ReorderButton({ items }: { items: OrderedItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ notes: string[]; added: boolean } | null>(null);

  async function reorder() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/tienda/carrito?ids=${encodeURIComponent(items.map((i) => i.variantId).join(","))}`);
      if (!res.ok) throw new Error(String(res.status));
      const { variants } = (await res.json()) as { variants: VariantInfo[] };
      const { lines, add } = useStoreCart.getState();
      const notes: string[] = [];
      let added = false;
      for (const item of items) {
        const { name } = item;
        const available = variants.find((v) => v.id === item.variantId)?.available ?? 0;
        const wanted = Math.min(item.quantity, available, MAX_LINE_QUANTITY);
        if (wanted === 0) {
          notes.push(`${name} ya no está disponible.`);
          continue;
        }
        if (wanted < item.quantity) notes.push(`De ${name} solo ${wanted === 1 ? "queda 1" : `quedan ${wanted}`}.`);
        // Lo que ya estaba en el carrito cuenta: no se duplica.
        const current = lines.find((l) => l.variantId === item.variantId)?.quantity ?? 0;
        if (wanted > current) add(item.variantId, wanted - current);
        added = true;
      }
      if (notes.length === 0) {
        router.push(CART_HREF);
        return;
      }
      setResult({ notes, added });
    } catch {
      setResult({ notes: ["No hay conexión. Intenta de nuevo."], added: false });
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="status" className="empty:hidden">
        {result && (
          <ul className="flex flex-col gap-1 rounded-[18px] bg-pdp-tint-2 px-[18px] py-3.5 text-[17px] font-medium leading-6">
            {result.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </div>
      {result?.added ? (
        <Link href={CART_HREF} className={cartPrimaryButton}>
          Ver mi carrito
        </Link>
      ) : (
        <button type="button" onClick={reorder} aria-busy={busy} className={cartPrimaryButton}>
          Volver a pedir
        </button>
      )}
    </div>
  );
}
