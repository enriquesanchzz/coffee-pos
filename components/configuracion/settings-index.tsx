"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { ModuleHeader } from "@/components/layout/module-screen";
import { SearchField } from "@/components/layout/search-field";
import { SETTINGS_GROUPS } from "@/lib/navigation";
import { matchesSearch } from "@/lib/search";

// Ajustes: todas las secciones agrupadas, con un buscador que también
// encuentra por lo que hay dentro ("propinas" → Cobro).
export function SettingsIndex() {
  const [query, setQuery] = useState("");
  const groups = SETTINGS_GROUPS.map((group) => ({
    ...group,
    sections: query.trim() ? group.sections.filter((s) => matchesSearch(query, s.label, s.keywords, group.label)) : group.sections,
  })).filter((group) => group.sections.length > 0);

  return (
    <div className="flex h-full flex-col">
      <ModuleHeader title="Ajustes">
        <SearchField label="Buscar un ajuste" placeholder="Buscar un ajuste" value={query} onChange={setQuery} />
      </ModuleHeader>
      <div className="grid min-h-0 flex-1 auto-rows-min items-start gap-3 overflow-y-auto px-4 pb-6 pt-1 md:grid-cols-2 md:px-6 lg:grid-cols-3">
        {groups.length === 0 && (
          <p role="status" className="text-base text-muted-foreground">
            Ningún ajuste coincide.
          </p>
        )}
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label} className="rounded-2xl bg-card px-2 pb-2 pt-4">
            <h2 className="px-3 pb-1 text-base font-semibold">{group.label}</h2>
            <ul>
              {group.sections.map((section) => (
                <li key={section.href}>
                  <Link
                    href={section.href}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  >
                    {section.label}
                    <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
