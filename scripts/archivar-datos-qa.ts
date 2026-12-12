// Archiva los datos de prueba (QA) que quedaron en la base (S5, auditoría
// del sistema 10/12/2026). Qué se busca y qué se hace: lib/qa-data.ts.
//
//   npm run qa:archivar               solo lista, no cambia nada
//   npm run qa:archivar -- --aplicar  lista y pide escribir ARCHIVAR
//
// Usa DATABASE_URL del .env de la carpeta donde se corre. Respalda la base
// antes de aplicarlo (~/.coffee-pos-scripts/backup-db.sh).
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";
import { archiveQaData, findQaData } from "../lib/qa-data";

const money = (n: number) => `$${n.toFixed(2)}`;
const day = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  const apply = process.argv.includes("--aplicar");
  const db = new PrismaClient();
  try {
    const dbName = new URL(process.env.DATABASE_URL ?? "postgresql://x/desconocida").pathname.slice(1);
    console.log(`Base: ${dbName}\n`);
    const data = await findQaData(db);

    console.log(`Códigos de descuento QA (${data.codes.length}):`);
    for (const c of data.codes) {
      console.log(`  ${c.code}${c.isActive ? " (activo)" : ""} → ${c.used ? "se desactiva (lo usó una venta)" : "se borra"}`);
    }
    console.log(`\nPromociones QA (${data.promotions.length}) → se borran:`);
    for (const p of data.promotions) console.log(`  ${p.name}${p.isActive ? " (activa)" : ""}`);
    console.log(`\nÓrdenes de compra de centavos, sin nada recibido (${data.purchaseOrders.length}) → se borran:`);
    for (const o of data.purchaseOrders) console.log(`  ${o.id} · ${o.status} · ${day(o.createdAt)} · ${money(o.total)}`);
    const toCancel = data.sales.filter((s) => s.status !== "CANCELADA");
    console.log(`\nVentas con mesa QA (${data.sales.length}; ${toCancel.length} se cancelan, las demás ya lo están):`);
    for (const s of data.sales) {
      console.log(
        `  ${s.tableNumber} · ${s.status} · ${day(s.createdAt)} · ${money(s.total)}${s.status === "CANCELADA" ? "" : " → CANCELADA"}`
      );
    }

    const total = data.codes.length + data.promotions.length + data.purchaseOrders.length + toCancel.length;
    if (total === 0) {
      console.log("\nNo hay nada que archivar.");
      return;
    }
    if (!apply) {
      console.log("\nSolo se listó: no se cambió nada. Para archivar: npm run qa:archivar -- --aplicar");
      return;
    }

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`\nSe archivarán ${total} registros en "${dbName}". Escribe ARCHIVAR para continuar: `);
    rl.close();
    if (answer.trim() !== "ARCHIVAR") {
      console.log("Cancelado: no se cambió nada.");
      return;
    }
    const result = await archiveQaData(db, data);
    console.log("\nListo:", result);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
