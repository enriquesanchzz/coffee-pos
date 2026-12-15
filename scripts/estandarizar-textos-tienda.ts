// Estandariza nombres y descripciones de los productos de la tienda en
// línea de Pata de Perro (patadeperro.club/tienda). Reglas: lib/store-copy.ts
// (no inventa datos: lo que falta queda como [PENDIENTE_DATO]).
//
//   npm run tienda:textos                         vista previa (no cambia nada)
//   npm run tienda:textos -- --aplicar            respalda, muestra y pide escribir APLICAR
//   npm run tienda:textos -- --restaurar <respaldo.json>   regresa nombres y descripciones
//
// Opciones:
//   --solo-descripciones / --solo-nombres   cambiar solo una de las dos cosas
//   --incluir-pendientes   escribe también las líneas con [PENDIENTE_DATO]
//                          (por defecto se publica solo lo verificado)
//   --marcas=BARK,KONG     marcas que se escriben en mayúsculas
//   --todos                incluye productos de Pet Shop ocultos de la tienda
//
// Cada corrida deja en respaldos/tienda-textos/<fecha>/:
//   respaldo.json        nombres y descripciones actuales (para --restaurar)
//   vista-previa.json    antes / después / avisos de cada producto
//   vista-previa.csv     lo mismo, para abrir en Excel o Sheets
//
// Usa DATABASE_URL del .env de la carpeta donde se corre. El nombre también
// cambia en el POS (es el mismo producto). Respalda la base antes de
// aplicarlo (~/.coffee-pos-scripts/backup-db.sh).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_BRANDS, proposeCopy, type CopyProposal } from "../lib/store-copy";

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const inline = args.find((a) => a.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};

type BackupRow = { id: string; name: string; onlineDescription: string | null; updatedAt: string };
type Backup = { createdAt: string; database: string; products: BackupRow[] };

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function outDir(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = join(process.cwd(), "respaldos", "tienda-textos", stamp);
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
  if (!Array.isArray(backup.products)) throw new Error("El archivo no es un respaldo de este script.");
  console.log(`Respaldo del ${backup.createdAt} (base ${backup.database}): ${backup.products.length} productos.`);
  if (backup.database !== dbName) console.log(`¡Ojo! La base actual es "${dbName}".`);
  if (!(await confirm(`Se regresarán nombres y descripciones en "${dbName}".`, "RESTAURAR"))) {
    console.log("Cancelado: no se cambió nada.");
    return;
  }
  await db.$transaction(
    backup.products.map((p) =>
      db.product.updateMany({ where: { id: p.id }, data: { name: p.name, onlineDescription: p.onlineDescription } })
    )
  );
  console.log("Listo: se restauraron los textos del respaldo.");
}

async function main() {
  const db = new PrismaClient();
  try {
    const dbName = new URL(process.env.DATABASE_URL ?? "postgresql://x/desconocida").pathname.slice(1);
    console.log(`Base: ${dbName}\n`);

    const restoreFile = value("--restaurar");
    if (restoreFile) return await restore(db, restoreFile, dbName);

    const apply = has("--aplicar");
    const onlyNames = has("--solo-nombres");
    const onlyDescriptions = has("--solo-descripciones");
    const keepPending = has("--incluir-pendientes");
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
      include: {
        category: { include: { parent: { select: { name: true } } } },
        variants: { where: { isActive: true }, select: { name: true, size: true } },
      },
      orderBy: { name: "asc" },
    });

    const dir = outDir();
    const backup: Backup = {
      createdAt: new Date().toISOString(),
      database: dbName,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        onlineDescription: p.onlineDescription,
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
    writeFileSync(join(dir, "respaldo.json"), JSON.stringify(backup, null, 2));

    const proposals: (CopyProposal & { category: string })[] = products.map((p) => ({
      category: p.category.name,
      ...proposeCopy(
        {
          id: p.id,
          name: p.name,
          category: p.category.name,
          parentCategory: p.category.parent?.name ?? null,
          description: p.onlineDescription,
          variants: p.variants,
        },
        { brands, keepPending }
      ),
    }));
    const nameChanges = onlyDescriptions ? [] : proposals.filter((p) => p.name.after !== p.name.before);
    const descChanges = onlyNames ? [] : proposals.filter((p) => (p.description.after ?? "") !== (p.description.before ?? ""));

    writeFileSync(join(dir, "vista-previa.json"), JSON.stringify(proposals, null, 2));
    const header = [
      "id",
      "categoria",
      "seccion",
      "nombre_antes",
      "nombre_despues",
      "largo_nombre",
      "descripcion_antes",
      "descripcion_despues",
      "vista_previa_con_pendientes",
      "avisos",
      "texto_original_omitido",
    ];
    const rows = proposals.map((p) =>
      [
        p.id,
        p.category,
        p.section ?? "",
        p.name.before,
        p.name.after,
        p.name.after.length,
        p.description.before,
        p.description.after,
        p.descriptionPreview,
        p.flags.join(" "),
        p.omitted.join(" | "),
      ]
        .map(csvCell)
        .join(",")
    );
    // BOM para que Excel abra bien los acentos.
    writeFileSync(join(dir, "vista-previa.csv"), "﻿" + [header.join(","), ...rows].join("\n"));

    for (const p of proposals) {
      const nameChanged = nameChanges.includes(p);
      const descChanged = descChanges.includes(p);
      if (!nameChanged && !descChanged && p.flags.length === 0) continue;
      console.log(`— ${p.name.before}  [${p.category}${p.section ? ` → ${p.section}` : ""}]`);
      if (nameChanged) console.log(`  nombre:  "${p.name.before}"\n       →   "${p.name.after}" (${p.name.after.length})`);
      if (descChanged) {
        console.log("  descripción antes:");
        console.log((p.description.before ?? "(vacía)").replace(/^/gm, "    "));
        console.log("  descripción después:");
        console.log((p.description.after ?? "(vacía)").replace(/^/gm, "    "));
      }
      if (p.flags.length) console.log(`  avisos: ${p.flags.join(", ")}`);
      if (p.omitted.length) console.log(`  texto original que no quedó (revísalo): ${p.omitted.join(" | ")}`);
      console.log("");
    }

    const flagged = (f: string) => proposals.filter((p) => p.flags.includes(f as never)).length;
    console.log(`Productos revisados: ${proposals.length}`);
    console.log(`Nombres que cambian: ${nameChanges.length} · descripciones que cambian: ${descChanges.length}`);
    console.log(
      `Avisos: ${flagged("nombre_largo")} nombres > 65 letras, ${flagged("revisar_mayusculas")} venían en mayúsculas (revisa marcas y nombres propios), ${flagged("datos_pendientes")} con datos pendientes, ` +
        `${flagged("texto_original_omitido")} con texto original omitido, ${flagged("sin_seccion")} sin sección`
    );
    console.log(`\nRespaldo y vista previa en: ${dir}`);

    if (!apply) {
      console.log("\nSolo vista previa: no se cambió nada. Para aplicar: npm run tienda:textos -- --aplicar");
      return;
    }
    const total = new Set([...nameChanges, ...descChanges]).size;
    if (total === 0) {
      console.log("\nNo hay nada que cambiar.");
      return;
    }
    if (!(await confirm(`\nSe actualizarán ${total} productos en "${dbName}".`, "APLICAR"))) {
      console.log("Cancelado: no se cambió nada.");
      return;
    }

    // Si alguien editó un producto desde el respaldo, ese se salta (no se
    // pisa un cambio que no aparece en la vista previa).
    const since = new Map(backup.products.map((p) => [p.id, new Date(p.updatedAt)]));
    let updated = 0;
    const skipped: string[] = [];
    await db.$transaction(async (tx) => {
      for (const p of new Set([...nameChanges, ...descChanges])) {
        const data: Prisma.ProductUpdateManyMutationInput = {};
        if (nameChanges.includes(p)) data.name = p.name.after;
        if (descChanges.includes(p)) data.onlineDescription = p.description.after;
        const res = await tx.product.updateMany({ where: { id: p.id, updatedAt: since.get(p.id) }, data });
        if (res.count === 1) updated++;
        else skipped.push(p.name.before);
      }
    });
    writeFileSync(join(dir, "aplicado.json"), JSON.stringify({ appliedAt: new Date().toISOString(), updated, skipped }, null, 2));
    console.log(`\nListo: ${updated} productos actualizados.`);
    if (skipped.length) console.log(`Se saltaron (cambiaron desde el respaldo, corre de nuevo): ${skipped.join(", ")}`);
    console.log(`Para deshacer: npm run tienda:textos -- --restaurar ${join(dir, "respaldo.json")}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
