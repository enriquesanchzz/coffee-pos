import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Datos de ejemplo de la tienda en línea (Fase 2): subcategorías vacías y
// la colección "Navidad". No borra ni mueve nada:
//   - Subcategorías: se crean bajo la categoría principal si existe y no
//     hay otra categoría con ese nombre. Los productos se pasan a mano
//     (Productos → editar producto → categoría).
//   - Navidad: se crea (o se completa) con los productos encontrados por
//     nombre; los que no aparezcan se reportan.
// Se puede correr varias veces: solo agrega lo que falta.
//
//   npm run prisma:seed-tienda

// Categoría principal (se busca por inicio del nombre, sin acentos) →
// subcategorías.
const SUBCATEGORIES: { parent: string; children: string[] }[] = [
  { parent: "Ropa", children: ["Suéteres y sudaderas", "Vestidos", "Camisas y jerseys", "Chamarras", "Disfraces"] },
  { parent: "Juguetes", children: ["Pelotas", "Peluches", "Mordedores y dentales", "Interactivos"] },
  { parent: "Accesorios", children: ["Descanso", "Verano"] },
];

const CHRISTMAS = {
  name: "Navidad",
  slug: "navidad",
  // Partes del nombre que identifican cada producto.
  products: ["Suéter Navideño Nórdico", "Renos y Pinos", "Vestido Capa Navideño", "Santa Claus"],
};

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

async function seedSubcategories() {
  const categories = await prisma.productCategory.findMany({
    where: { businessUnit: "PET_SHOP", parentId: null },
    select: { id: true, name: true, _count: { select: { products: true } } },
  });
  const allNames = new Set((await prisma.productCategory.findMany({ select: { name: true } })).map((c) => plain(c.name)));
  for (const group of SUBCATEGORIES) {
    // Si varias empiezan igual, la que tiene más productos.
    const parent = categories
      .filter((c) => plain(c.name).startsWith(plain(group.parent)))
      .sort((a, b) => b._count.products - a._count.products)[0];
    if (!parent) {
      console.log(`· Sin categoría principal "${group.parent}…": no se crean sus subcategorías.`);
      continue;
    }
    for (const name of group.children) {
      if (allNames.has(plain(name))) {
        console.log(`· "${name}" ya existe; no se toca.`);
        continue;
      }
      await prisma.productCategory.create({ data: { name, parentId: parent.id, businessUnit: "PET_SHOP" } });
      allNames.add(plain(name));
      console.log(`+ Subcategoría "${name}" en "${parent.name}".`);
    }
  }
}

async function seedChristmas() {
  const products = await prisma.product.findMany({
    where: { isActive: true, category: { businessUnit: "PET_SHOP" } },
    select: { id: true, name: true },
  });
  const found: string[] = [];
  for (const part of CHRISTMAS.products) {
    const matches = products.filter((p) => plain(p.name).includes(plain(part)));
    if (matches.length === 0) console.log(`! No se encontró un producto con "${part}".`);
    else if (matches.length > 1) console.log(`! "${part}" coincide con ${matches.length} productos; se agregan todos.`);
    found.push(...matches.map((p) => p.id));
  }
  const collection = await prisma.collection.upsert({
    where: { slug: CHRISTMAS.slug },
    update: {},
    create: { name: CHRISTMAS.name, slug: CHRISTMAS.slug, featured: true },
  });
  const existing = await prisma.collectionProduct.count({ where: { collectionId: collection.id } });
  const added = await prisma.collectionProduct.createMany({
    data: [...new Set(found)].map((productId, i) => ({ collectionId: collection.id, productId, sortOrder: existing + i })),
    skipDuplicates: true,
  });
  console.log(`+ Colección "${collection.name}": ${added.count} productos agregados (${existing + added.count} en total).`);
}

async function main() {
  await seedSubcategories();
  await seedChristmas();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
