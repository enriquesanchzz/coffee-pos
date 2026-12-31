"use client";

import { create } from "zustand";

// Al agregar, la foto vuela al carrito y el contador brinca (app/globals.css
// .pdp-vuela y .pdp-brinca). Solo adorno: el carrito ya cambió.
const useCartFly = create<{ count: number; imageUrl: string | null }>()(() => ({ count: 0, imageUrl: null }));

export function flyToCart(imageUrl: string | null) {
  useCartFly.setState((s) => ({ count: s.count + 1, imageUrl }));
}

export const useCartFlyCount = () => useCartFly((s) => s.count);

export function CartFly() {
  const { count, imageUrl } = useCartFly();
  if (count === 0 || !imageUrl) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={count}
      src={imageUrl}
      alt=""
      aria-hidden="true"
      className="pdp-vuela pointer-events-none fixed bottom-7 right-6 z-40 h-[90px] w-[90px] rounded-2xl object-contain opacity-0 md:bottom-auto md:top-2"
    />
  );
}
