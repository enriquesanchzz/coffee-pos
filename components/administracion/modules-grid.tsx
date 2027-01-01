"use client";

import Link from "next/link";
import { MODULE_ICONS } from "@/components/layout/sidebar";
import { ADMIN_MODULES } from "@/lib/navigation";

// "Administrar": en celular, la barra de abajo solo lleva cinco módulos; aquí
// están todos.
export function ModulesGrid() {
  return (
    <section aria-labelledby="administrar" className="flex flex-col gap-2 md:hidden">
      <h2 id="administrar" className="px-1 text-base font-semibold">
        Administrar
      </h2>
      <ul className="grid grid-cols-3 gap-2">
        {ADMIN_MODULES.filter((mod) => !mod.exact).map((mod) => {
          const Icon = MODULE_ICONS[mod.icon];
          return (
            <li key={mod.href}>
              <Link
                href={mod.href}
                className="flex h-20 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card text-[14px] font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Icon className="h-6 w-6" aria-hidden="true" />
                {mod.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
