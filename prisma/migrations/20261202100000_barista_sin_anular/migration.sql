-- Anular ventas lo autoriza un gerente o administrador: BARISTA pierde
-- VENTA_CANCELAR y GERENTE lo conserva explícitamente (antes lo heredaba
-- de BARISTA). Igual que la matriz de prisma/seed.ts.
DELETE FROM "role_permissions"
WHERE "permission" = 'VENTA_CANCELAR'
  AND "roleId" IN (SELECT "id" FROM "roles" WHERE "name" = 'BARISTA');

INSERT INTO "role_permissions" ("id", "roleId", "permission")
SELECT 'rp-gerente-venta-cancelar', "id", 'VENTA_CANCELAR'
FROM "roles" WHERE "name" = 'GERENTE'
ON CONFLICT ("roleId", "permission") DO NOTHING;
