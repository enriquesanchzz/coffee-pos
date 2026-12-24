-- CreateTable
CREATE TABLE "checklists" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_items" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_checks" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklist_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "checklist_items_checklistId_sortOrder_idx" ON "checklist_items"("checklistId", "sortOrder");

-- CreateIndex
CREATE INDEX "checklist_checks_periodKey_idx" ON "checklist_checks"("periodKey");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_checks_itemId_periodKey_key" ON "checklist_checks"("itemId", "periodKey");

-- AddForeignKey
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_checks" ADD CONSTRAINT "checklist_checks_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "checklist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_checks" ADD CONSTRAINT "checklist_checks_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Listas iniciales (se pueden editar o desactivar en Administración → Checklists).
INSERT INTO "checklists" ("id", "name", "frequency", "sortOrder") VALUES
  ('checklist-apertura', 'Apertura', 'DIARIA', 0),
  ('checklist-cierre', 'Cierre', 'DIARIA', 1),
  ('checklist-semanal', 'Revisión semanal', 'SEMANAL', 2)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "checklist_items" ("id", "checklistId", "label", "sortOrder") VALUES
  ('checklist-apertura-1', 'checklist-apertura', 'Abrir la caja con el fondo contado', 0),
  ('checklist-apertura-2', 'checklist-apertura', 'Encender la máquina de espresso y el molino', 1),
  ('checklist-apertura-3', 'checklist-apertura', 'Revisar leche, pan e ingredientes del día', 2),
  ('checklist-apertura-4', 'checklist-apertura', 'Limpiar mesas, barra y vitrina', 3),
  ('checklist-apertura-5', 'checklist-apertura', 'Revisar pedidos en línea pendientes', 4),
  ('checklist-cierre-1', 'checklist-cierre', 'Hacer el corte de caja', 0),
  ('checklist-cierre-2', 'checklist-cierre', 'Limpiar la máquina de espresso y el vaporizador', 1),
  ('checklist-cierre-3', 'checklist-cierre', 'Guardar y etiquetar lo que sobró', 2),
  ('checklist-cierre-4', 'checklist-cierre', 'Sacar la basura', 3),
  ('checklist-cierre-5', 'checklist-cierre', 'Apagar equipos y cerrar con llave', 4),
  ('checklist-semanal-1', 'checklist-semanal', 'Revisar existencias bajas y pedir a proveedores', 0),
  ('checklist-semanal-2', 'checklist-semanal', 'Revisar caducidades', 1),
  ('checklist-semanal-3', 'checklist-semanal', 'Limpieza profunda de refrigeradores', 2),
  ('checklist-semanal-4', 'checklist-semanal', 'Revisar el buzón de quejas y las opiniones', 3)
ON CONFLICT ("id") DO NOTHING;
