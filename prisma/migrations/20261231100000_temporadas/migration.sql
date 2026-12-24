-- CreateTable
CREATE TABLE "seasons" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startMonth" INTEGER NOT NULL,
    "startDay" INTEGER NOT NULL,
    "endMonth" INTEGER NOT NULL,
    "endDay" INTEGER NOT NULL,
    "leadDays" INTEGER NOT NULL DEFAULT 21,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seasons_pkey" PRIMARY KEY ("id")
);


-- Temporadas de México para empezar (se pueden editar o desactivar).
INSERT INTO "seasons" ("id", "name", "startMonth", "startDay", "endMonth", "endDay", "leadDays", "notes") VALUES
  ('temporada-reyes', 'Día de Reyes', 1, 2, 1, 6, 21, 'Juguetes y premios para regalo.'),
  ('temporada-san-valentin', 'San Valentín', 2, 7, 2, 14, 21, 'Regalos, accesorios rojos y bebidas especiales.'),
  ('temporada-dia-nino', 'Día del Niño', 4, 25, 4, 30, 21, 'Juguetes y promociones familiares.'),
  ('temporada-dia-madres', 'Día de las Madres', 5, 4, 5, 10, 21, 'Regalos y paquetes para mamá.'),
  ('temporada-dia-perro', 'Día Internacional del Perro', 8, 20, 8, 26, 21, 'Snacks, premios y promociones de la tienda.'),
  ('temporada-fiestas-patrias', 'Fiestas patrias', 9, 10, 9, 16, 14, 'Ropa y accesorios tricolor.'),
  ('temporada-halloween-muertos', 'Halloween y Día de Muertos', 10, 20, 11, 2, 30, 'Disfraces y bebidas de temporada.'),
  ('temporada-buen-fin', 'El Buen Fin', 11, 13, 11, 17, 21, 'Las fechas cambian cada año: ajústalas.'),
  ('temporada-navidad', 'Navidad y Año Nuevo', 12, 1, 12, 31, 30, 'Regalos, suéteres, paquetes y bebidas de temporada.');
