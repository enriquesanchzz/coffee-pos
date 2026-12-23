"use client";

import { useState } from "react";
import type { StoreProduct } from "@/lib/online-store";
import { ProductCard } from "./product-card";

// "Combínalo con" / "Agrega a tu pedido" (lib/complements.ts).
export function ComplementRow({ title, products, testId }: { title: string; products: StoreProduct[]; testId: string }) {
  const [announce, setAnnounce] = useState("");
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={`${testId}-titulo`} className="flex flex-col gap-3" data-testid={testId}>
      <h2 id={`${testId}-titulo`} className="text-lg font-semibold">
        {title}
      </h2>
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:grid-cols-4">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} onAdded={setAnnounce} onFavorite={setAnnounce} />
        ))}
      </ul>
      <p className="sr-only" role="status">
        {announce}
      </p>
    </section>
  );
}
