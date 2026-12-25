import { Prisma } from "@prisma/client";

// Fecha para comparar contra columnas DateTime dentro de $queryRaw.
// Prisma guarda los DateTime en columnas `timestamp without time zone` con
// la hora UTC, pero manda los Date de $queryRaw como timestamptz; Postgres
// entonces lee la columna en la zona de la sesión (America/Mexico_City) y la
// corre 6 h: lo de las últimas 6 h quedaba fuera de `<= ahora` (la analítica
// de la tienda no mostraba las visitas del día). Con esto la comparación es
// UTC contra UTC, sin importar la zona del servidor.
export function sqlUtc(date: Date): Prisma.Sql {
  return Prisma.sql`(${date}::timestamptz AT TIME ZONE 'UTC')`;
}
