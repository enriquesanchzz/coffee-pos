import type { Metadata } from "next";
import Link from "next/link";
import type { PetSpecies } from "@prisma/client";
import { matchesSearch } from "@/lib/search";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { filterPillClass } from "@/components/layout/module-classes";
import { UrlSearch } from "@/components/layout/routed-split";
import { pluralize } from "@/lib/utils";
import { ClientesLayout } from "@/components/clientes/clientes-layout";

export const metadata: Metadata = { title: "Mascotas" };

// Copia local: SPECIES_LABELS vive en un componente de cliente.
const SPECIES: Record<PetSpecies, string> = { PERRO: "Perro", GATO: "Gato", OTRO: "Otro" };
const FILTERS: [PetSpecies | null, string][] = [
  [null, "Todas"],
  ["PERRO", "Perros"],
  ["GATO", "Gatos"],
  ["OTRO", "Otros"],
];
const LIMIT = 200;

// Todas las mascotas registradas con su dueño, para buscarlas sin saber de
// quién son (por nombre, raza, alergia o dueño). Se editan desde la ficha
// del cliente.
export default async function MascotasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; especie?: string }>;
}) {
  const employee = await requireAdminPage("/clientes/mascotas");
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const species = params.especie && params.especie in SPECIES ? (params.especie as PetSpecies) : null;

  // Filtro en memoria con la búsqueda tolerante del mostrador (sin acentos:
  // "lacteos" encuentra "lácteos"); las mascotas son pocas.
  const all = await prisma.pet.findMany({
    where: species ? { species } : {},
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { customer: { select: { id: true, name: true, phone: true } } },
  });
  const matching = query
    ? all.filter((p) => matchesSearch(query, p.name, p.breed, p.allergies.join(" "), p.customer.name))
    : all;
  const total = matching.length;
  const pets = matching.slice(0, LIMIT);

  const href = (especie: PetSpecies | null, q = query) => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (especie) next.set("especie", especie);
    return next.size ? `/clientes/mascotas?${next}` : "/clientes/mascotas";
  };

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout
        header={
          <>
            <UrlSearch label="Buscar mascotas" placeholder="Nombre o dueño" value={query} baseHref={href(species, "")} />
            <nav aria-label="Especie" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
              {FILTERS.map(([value, label]) => (
                <Link key={label} href={href(value)} replace aria-current={species === value ? "true" : undefined} className={filterPillClass(species === value)}>
                  {label}
                </Link>
              ))}
            </nav>
          </>
        }
      >
        <div className="px-4 pb-6 md:px-6">
          <p role="status" className="px-1 pb-2 text-sm text-muted-foreground">
            {total === 0 ? "Ninguna mascota coincide." : pluralize(total, "mascota")}
            {total > LIMIT && ` · se muestran las primeras ${LIMIT}`}
          </p>
          <ul aria-label="Mascotas" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pets.map((pet) => (
              <li key={pet.id}>
                <Link
                  href={`/clientes/${pet.customer.id}`}
                  className="flex h-full items-center gap-3 rounded-2xl bg-card p-4 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-success-muted text-xl font-semibold">
                    {pet.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pet.photoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span aria-hidden="true">{pet.name.charAt(0).toUpperCase()}</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    <span className="block text-base font-semibold leading-6">{pet.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {SPECIES[pet.species]} · {pet.breed || "Sin raza registrada"}
                    </span>
                    <span className="block text-sm">{pet.customer.name}</span>
                    {pet.allergies.length > 0 && (
                      <span className="mt-1 block w-fit rounded-lg bg-warning-muted px-2 py-0.5 text-sm text-foreground">Alergias: {pet.allergies.join(", ")}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
