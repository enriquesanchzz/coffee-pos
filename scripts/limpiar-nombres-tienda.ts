// Limpia los nombres de los productos de la tienda en línea (reglas en
// lib/store-names.ts; no inventa nada). Adaptado del PR #106.
//
//   npm run tienda:nombres                                vista previa (no cambia nada)
//   npm run tienda:nombres -- --aplicar                   respalda, muestra y pide escribir APLICAR
//   npm run tienda:nombres -- --restaurar <respaldo.json> regresa los nombres del respaldo
//
// Opciones:
//   --marcas=BARK,KONG   marcas que se escriben en mayúsculas
//   --todos              incluye productos de Pet Shop ocultos de la tienda
//
// Cada corrida deja en respaldos/tienda-nombres/<fecha>/:
//   respaldo.json        nombres actuales (para --restaurar)
//   vista-previa.csv     antes / después / avisos, para abrir en Excel o Sheets
//
// Usa DATABASE_URL del .env de la carpeta donde se corre. El nombre también
// cambia en el POS (es el mismo producto). Respalda la base antes de aplicar.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { PrismaClient, type Prisma } from "@prisma/client";
import { DEFAULT_BRANDS, proposeNames, type NameProposal } from "../lib/store-names";

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const inline = args.find((a) => a.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};

type BackupRow = { id: string; name: string; updatedAt: string };
type Backup = { kind: "tienda-nombres"; createdAt: string; database: string; products: BackupRow[] };

const FLAG_TEXT: Record<string, string> = {
  nombre_largo: "más de 65 letras",
  revisar_mayusculas: "venía en mayúsculas: revisa marcas y nombres propios",
  nombre_repetido: "otro producto se llama igual: agrégale lo que lo distingue",
  talla_distinta: "la talla del nombre no es la de su variante",
};

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function outDir(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = join(process.cwd(), "respaldos", "tienda-nombres", stamp);
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function confirm(question: string, word: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} Escribe ${word} para continuar: `);
  rl.close();
  return answer.trim() === word;
}

async function restore(db: PrismaClient, file: string, dbName: string) {
  const backup = JSON.parse(readFileSync(file, "utf8")) as Backup;
  if (backup.kind !== "tienda-nombres" || !Array.isArray(backup.products)) {
    throw new Error("El archivo no es un respaldo de este script.");
  }
  console.log(`Respaldo del ${backup.createdAt} (base ${backup.database}): ${backup.products.length} productos.`);
  if (backup.database !== dbName) console.log(`¡Ojo! La base actual es "${dbName}".`);
  if (!(await confirm(`Se regresarán los nombres en "${dbName}".`, "RESTAURAR"))) {
    console.log("Cancelado: no se cambió nada.");
    return;
  }
  await db.$transaction(backup.products.map((p) => db.product.updateMany({ where: { id: p.id }, data: { name: p.name } })));
  console.log("Listo: se restauraron los nombres del respaldo.");
}

async function main() {
  const db = new PrismaClient();
  try {
    const dbName = new URL(process.env.DATABASE_URL ?? "postgresql://x/desconocida").pathname.slice(1);
    console.log(`Base: ${dbName}\n`);

    const restoreFile = value("--restaurar");
    if (restoreFile) return await restore(db, restoreFile, dbName);

    const apply = has("--aplicar");
    const brands = [...DEFAULT_BRANDS, ...(value("--marcas")?.split(",").map((b) => b.trim()).filter(Boolean) ?? [])];

    // Los productos de la tienda (lib/online-store.ts STORE_PRODUCT_WHERE);
    // con --todos, cualquier producto de reventa de Pet Shop.
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      type: "REVENTA_DIRECTA",
      category: { businessUnit: "PET_SHOP" },
      ...(has("--todos") ? {} : { showOnline: true }),
    };
    const products = await db.product.findMany({
      where,
      // Solo lo que usa (sirve aunque la base aún no tenga migraciones nuevas).
      select: {
        id: true,
        name: true,
        updatedAt: true,
        category: { select: { name: true } },
        variants: { where: { isActive: true }, select: { size: true } },
      },
      orderBy: { name: "asc" },
    });

    const dir = outDir();
    const backup: Backup = {
      kind: "tienda-nombres",
      createdAt: new Date().toISOString(),
      database: dbName,
      products: products.map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt.toISOString() })),
    };
    writeFileSync(join(dir, "respaldo.json"), JSON.stringify(backup, null, 2));

    const category = new Map(products.map((p) => [p.id, p.category.name]));
    const proposals = proposeNames(
      products.map((p) => ({ id: p.id, name: p.name, sizes: p.variants.map((v) => v.size) })),
      brands
    );
    const changes = proposals.filter((p) => p.after !== p.before);

    const header = ["id", "categoria", "nombre_antes", "nombre_despues", "largo", "avisos"];
    const rows = proposals.map((p) =>
      [p.id, category.get(p.id), p.before, p.after, p.after.length, p.flags.map((f) => FLAG_TEXT[f]).join(" | ")]
        .map(csvCell)
        .join(",")
    );
    // BOM para que Excel abra bien los acentos.
    writeFileSync(join(dir, "vista-previa.csv"), "﻿" + [header.join(","), ...rows].join("\n"));

    const show = (p: NameProposal) => {
      console.log(`— [${category.get(p.id)}]`);
      if (p.after !== p.before) console.log(`  "${p.before}"\n→ "${p.after}"`);
      else console.log(`  "${p.before}" (sin cambio)`);
      for (const f of p.flags) console.log(`  aviso: ${FLAG_TEXT[f]}`);
      console.log("");
    };
    proposals.filter((p) => p.after !== p.before || p.flags.length > 0).forEach(show);

    console.log(`Productos revisados: ${proposals.length} · nombres que cambian: ${changes.length}`);
    console.log(`Con avisos: ${proposals.filter((p) => p.flags.length).length} (se revisan a mano en Productos)`);
    console.log(`\nRespaldo y vista previa en: ${dir}`);

    if (!apply) {
      console.log("\nSolo vista previa: no se cambió nada. Para aplicar: npm run tienda:nombres -- --aplicar");
      return;
    }
    if (changes.length === 0) {
      console.log("\nNo hay nada que cambiar.");
      return;
    }
    if (!(await confirm(`\nSe cambiarán ${changes.length} nombres en "${dbName}".`, "APLICAR"))) {
      console.log("Cancelado: no se cambió nada.");
      return;
    }

    // Si alguien editó un producto desde el respaldo, ese se salta (no se
    // pisa un cambio que no aparece en la vista previa).
    const since = new Map(backup.products.map((p) => [p.id, new Date(p.updatedAt)]));
    let updated = 0;
    const skipped: string[] = [];
    await db.$transaction(async (tx) => {
      for (const p of changes) {
        const res = await tx.product.updateMany({ where: { id: p.id, updatedAt: since.get(p.id) }, data: { name: p.after } });
        if (res.count === 1) updated++;
        else skipped.push(p.before);
      }
    });
    writeFileSync(join(dir, "aplicado.json"), JSON.stringify({ appliedAt: new Date().toISOString(), updated, skipped }, null, 2));
    console.log(`\nListo: ${updated} nombres actualizados.`);
    if (skipped.length) console.log(`Se saltaron (cambiaron desde el respaldo, corre de nuevo): ${skipped.join(", ")}`);
    console.log(`Para deshacer: npm run tienda:nombres -- --restaurar ${join(dir, "respaldo.json")}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
