// Prepara la base de prueba antes de levantar el servidor de prueba (lo
// llama webServer.command en playwright.config.ts). No destructivo a
// propósito: `migrate deploy` crea la base si no existe y aplica las
// migraciones pendientes, y los tres seeds son idempotentes (upserts). Las
// pruebas comparan diferencias (ej. inventario antes/después) y usan
// nombres únicos, así que no necesitan una base vacía. Para empezar de
// cero, borra la base de prueba a mano (nunca la de desarrollo).
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env: process.env });
run("npx prisma migrate deploy");
run("npx ts-node prisma/seed.ts");
run("npx ts-node prisma/seed-demo.ts");
run("npx ts-node prisma/seed-lapso.ts");

// PIN por venta (Configuración → Seguridad) viene encendido por default; la
// suite hace varias ventas seguidas con un solo inicio de sesión, así que se
// apaga aquí. e2e/pin-por-venta.spec.ts lo enciende para probarlo.
run(
  `npx prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
UPDATE "branches" SET "requirePinPerSale" = false;
SQL`
);

// La suite vende muchos Latte Chico y los seeds (upserts) no reponen el
// inventario: tras varias corridas el vaso de 8 oz quedaba en negativo y el
// cobro pedía "de todos modos", tumbando pruebas sin relación. Se repone
// solo si bajó de 100 (las pruebas comparan diferencias, no valores).
run(
  `npx prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
UPDATE "inventory_stocks" SET "quantity" = 500 WHERE "ingredientId" = 'ing-vaso-8oz' AND "quantity" < 100;
SQL`
);
