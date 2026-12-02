import type { Metadata } from "next";
import Link from "next/link";
import type { PetSpecies } from "@prisma/client";
import { matchesSearch } from "@/lib/search";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Mascotas" };

// Copia local: SPECIES_LABELS vive en un componente de cliente.
const SPECIES: Record<PetSpecies, string> = { PERRO: "Perro", GATO: "Gato", OTRO: "Otro" };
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

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader
            level={2}
            title="Mascotas"
            description="Todas las mascotas de los clientes; se buscan por nombre, raza, alergia o dueño. Para agregar o editar una, abre la ficha de su dueño."
          />

          <form action="/clientes/mascotas" role="search" className="flex flex-wrap gap-2">
            <Input
              name="q"
              defaultValue={query}
              placeholder="Buscar…"
              aria-label="Buscar mascotas"
              className="h-11 min-w-48 flex-1"
            />
            <Select name="especie" defaultValue={species ?? ""} aria-label="Especie" className="h-11 w-36">
              <option value="">Todas</option>
              {Object.entries(SPECIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="outline" className="h-11">
              Buscar
            </Button>
          </form>

          <Card>
            <CardContent className="flex flex-col pt-4">
              <p className="mb-2 text-sm font-semibold">
                {total} {total === 1 ? "mascota" : "mascotas"}
                {total > LIMIT && <span className="font-normal text-muted-foreground"> · se muestran las primeras {LIMIT}</span>}
              </p>
              {pets.length === 0 && <p className="py-4 text-sm text-muted-foreground">Ninguna mascota coincide.</p>}
              <ul className="flex flex-col divide-y divide-border">
                {pets.map((pet) => (
                  <li key={pet.id}>
                    <Link
                      href={`/clientes/${pet.customer.id}`}
                      className="flex items-center gap-3 rounded-md px-1 py-3 hover:bg-muted"
                    >
                      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-semibold text-muted-foreground">
                        {pet.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={pet.photoUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          pet.name.charAt(0).toUpperCase()
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {pet.name}{" "}
                          <span className="text-sm font-normal text-muted-foreground">
                            · {SPECIES[pet.species]}
                            {pet.breed ? ` · ${pet.breed}` : ""}
                          </span>
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Dueño: {pet.customer.name}
                          {pet.customer.phone ? ` · ${pet.customer.phone}` : ""}
                        </span>
                      </span>
                      {pet.allergies.length > 0 && (
                        <span className="flex flex-wrap justify-end gap-1">
                          {pet.allergies.map((a) => (
                            <Badge key={a} variant="warning">
                              {a}
                            </Badge>
                          ))}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
