// Limpia la base: se quedan los empleados, Pet Shop y una clienta. Qué se
// borra exactamente: lib/limpiar-base.ts y docs/limpieza-base.md.
//
//   --cliente "Aolani"   quién se queda (nombre, o teléfono a 10 dígitos)
//   --aplicar            borra de verdad; sin esto solo enseña los números
//
// No se puede deshacer: respalda la base antes.
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";
import { cleanDatabase, CleanupError, findCustomerToKeep, type CleanupReport } from "../lib/limpiar-base";

function argument(name: string) {
  const i = process.argv.indexOf(name);
  return i === -1 ? "" : (process.argv[i + 1] ?? "");
}

function print(report: CleanupReport, title: string) {
  console.log(`\n${title}`);
  for (const [label, n] of report.deleted) console.log(`  ${String(n).padStart(6)}  ${label}`);
  console.log("\nSe queda:");
  for (const [label, n] of report.kept) console.log(`  ${String(n).padStart(6)}  ${label}`);
  for (const w of report.warnings) console.log(`\n  OJO: ${w}`);
}

async function main() {
  const db = new PrismaClient();
  try {
    const dbName = new URL(process.env.DATABASE_URL ?? "postgresql://x/desconocida").pathname.slice(1);
    const customer = await findCustomerToKeep(db, argument("--cliente"));
    console.log(`Base: ${dbName}`);
    console.log(`Clienta que se queda: ${customer.name} · ${customer.phone ?? "sin teléfono"}`);

    print(await cleanDatabase(db, customer.id, { apply: false }), "Se borraría:");
    if (!process.argv.includes("--aplicar")) {
      console.log("\nSolo fue un ensayo: no se cambió nada. Para borrar, agrega --aplicar.");
      return;
    }

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`\nNo se puede deshacer. ¿Ya hiciste el respaldo? Escribe BORRAR para limpiar "${dbName}": `);
    rl.close();
    if (answer.trim() !== "BORRAR") {
      console.log("Cancelado: no se cambió nada.");
      return;
    }
    print(await cleanDatabase(db, customer.id, { apply: true }), "Listo. Se borró:");
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof CleanupError ? `\n${err.message}\nNo se cambió nada.` : err);
  process.exit(1);
});
