-- Auditoría 21/12/2026: índices para las tablas de mayor volumen (ventas,
-- renglones, pagos, movimientos de inventario y de caja, turnos). Solo crea
-- índices: no cambia datos.

-- CreateIndex
CREATE INDEX "cash_movements_shiftId_idx" ON "cash_movements"("shiftId");

-- CreateIndex
CREATE INDEX "inventory_movements_notes_idx" ON "inventory_movements"("notes");

-- CreateIndex
CREATE INDEX "inventory_movements_ingredientId_createdAt_idx" ON "inventory_movements"("ingredientId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_stockLocationId_createdAt_idx" ON "inventory_movements"("stockLocationId", "createdAt");

-- CreateIndex
CREATE INDEX "sale_item_modifiers_saleItemId_idx" ON "sale_item_modifiers"("saleItemId");

-- CreateIndex
CREATE INDEX "sale_items_saleId_idx" ON "sale_items"("saleId");

-- CreateIndex
CREATE INDEX "sale_items_productVariantId_idx" ON "sale_items"("productVariantId");

-- CreateIndex
CREATE INDEX "sale_payments_saleId_idx" ON "sale_payments"("saleId");

-- CreateIndex
CREATE INDEX "sales_shiftId_idx" ON "sales"("shiftId");

-- CreateIndex
CREATE INDEX "sales_branchId_createdAt_idx" ON "sales"("branchId", "createdAt");

-- CreateIndex
CREATE INDEX "sales_status_createdAt_idx" ON "sales"("status", "createdAt");

-- CreateIndex
CREATE INDEX "sales_customerId_idx" ON "sales"("customerId");

-- CreateIndex
CREATE INDEX "shifts_branchId_status_idx" ON "shifts"("branchId", "status");

