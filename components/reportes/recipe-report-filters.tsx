"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ProductCategoryOption } from "@/lib/recipes";
import { Select } from "@/components/ui/select";
import { filterPillClass } from "@/components/layout/module-classes";

const TEMPERATURE_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Todas" },
  { value: "CALIENTE", label: "Calientes" },
  { value: "FRIO", label: "Frías" },
  { value: "FRAPPE", label: "Frappé" },
];

export function RecipeReportFilters({
  categories,
  categoryId,
  temperature,
}: {
  categories: ProductCategoryOption[];
  categoryId: string;
  temperature: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Conserva lo buscado y el orden de la tabla.
  function hrefWith(changes: Record<"category" | "temperature", string>) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return `/reportes?${params}`;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Temperatura" className="-mx-4 flex max-w-[100vw] gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
        {TEMPERATURE_OPTIONS.map((opt) => (
          <Link
            key={opt.value}
            href={hrefWith({ category: categoryId, temperature: opt.value })}
            aria-current={temperature === opt.value ? "page" : undefined}
            className={filterPillClass(temperature === opt.value)}
          >
            {opt.label}
          </Link>
        ))}
      </nav>
      <Select
        aria-label="Categoría"
        value={categoryId}
        onChange={(e) => router.push(hrefWith({ category: e.target.value, temperature }))}
        className="h-11 rounded-full bg-card px-4 text-base sm:w-64"
      >
        <option value="">Todas las categorías</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.parentName ? `${c.parentName} — ${c.name}` : c.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
