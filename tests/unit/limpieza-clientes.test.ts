import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findDuplicatePairs,
  mapHeaders,
  mergeTags,
  pairKey,
  parseBirthDate,
  parseCsv,
  parseTags,
  phoneKey,
  planCustomerImport,
} from "../../lib/customer-cleanup-shared";

test("etiquetas: minúsculas, sin repetir, máximo 10", () => {
  assert.deepEqual(parseTags(" Mayoreo, vecino ;  VIP | mayoreo,, "), ["mayoreo", "vecino", "vip"]);
  assert.deepEqual(parseTags(["  Expo   Navidad "]), ["expo navidad"]);
  assert.throws(() => parseTags(Array.from({ length: 11 }, (_, i) => `t${i}`)), /Máximo 10/);
  assert.deepEqual(mergeTags(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
});

test("duplicados: teléfono, email, nombre + cumpleaños y nombre completo", () => {
  const c = (id: string, name: string, phone: string | null = null, email: string | null = null, birthDate: string | null = null) => ({
    id,
    name,
    phone,
    email,
    birthDate,
  });
  const pairs = findDuplicatePairs([
    c("1", "María López", "3411234567"),
    c("2", "Maria  LOPEZ", "+52 1 341 123 4567"),
    c("3", "Pedro Ruiz", null, "pedro@x.com"),
    c("4", "Pedro R.", null, "Pedro@X.com"),
    c("5", "Ana Gómez", null, null, "1990-05-21"),
    c("6", "ana gomez", null, null, "1990-05-21"),
    c("7", "Ana", "3330000000"),
    c("8", "Ana", "3330000001"),
  ]);
  const byKey = new Map(pairs.map((p) => [`${p.a}|${p.b}`, p.reasons]));
  assert.deepEqual(byKey.get("1|2"), ["telefono", "nombre"]);
  assert.deepEqual(byKey.get("3|4"), ["email"]);
  assert.deepEqual(byKey.get("5|6"), ["nombre_cumple"]);
  // "Ana" (una palabra) no basta.
  assert.equal(byKey.has("7|8"), false);
  // Los más seguros primero.
  assert.deepEqual(pairs.map((p) => p.reasons[0]), ["telefono", "email", "nombre_cumple"]);
  // Descartados ("no son la misma persona") ya no salen.
  assert.equal(findDuplicatePairs([c("1", "María López", "3411234567"), c("2", "Otra", "3411234567")], new Set([pairKey("2", "1")])).length, 0);
  assert.equal(phoneKey("341-123"), null);
});

test("CSV: comillas, punto y coma, BOM y renglones vacíos", () => {
  assert.deepEqual(parseCsv('\uFEFFNombre,Teléfono\r\n"López, María","341 123 4567"\r\n\r\n"Dice ""hola""",\n'), [
    ["Nombre", "Teléfono"],
    ["López, María", "341 123 4567"],
    ['Dice "hola"', ""],
  ]);
  assert.deepEqual(parseCsv("Nombre;Email\nAna;a@x.com"), [
    ["Nombre", "Email"],
    ["Ana", "a@x.com"],
  ]);
  assert.deepEqual(parseCsv("Nombre\tCelular\nAna\t3411234567"), [
    ["Nombre", "Celular"],
    ["Ana", "3411234567"],
  ]);
  assert.deepEqual(mapHeaders(["NOMBRE", "Teléfono", "Correo electrónico", "Cumpleaños", "Etiquetas", "Dirección", "Otra"]), {
    name: 0,
    phone: 1,
    email: 2,
    birthDate: 3,
    tags: 4,
    address: 5,
  });
});

test("fechas de cumpleaños", () => {
  assert.equal(parseBirthDate("21/05/1990"), "1990-05-21");
  assert.equal(parseBirthDate("1990-5-21"), "1990-05-21");
  assert.equal(parseBirthDate("1-2-85"), "1985-02-01");
  assert.equal(parseBirthDate(""), null);
  assert.throws(() => parseBirthDate("31/02/1990"), /no válida/);
  assert.throws(() => parseBirthDate("mayo"), /no reconocida/);
});

test("plan de importación: nuevos, existentes, errores y repetidos", () => {
  const existing = [
    { id: "c1", name: "María López", phone: "3411234567", email: null },
    { id: "c2", name: "Pedro Ruiz", phone: null, email: "pedro@x.com" },
  ];
  const csv = [
    "Nombre,Teléfono,Email,Cumpleaños,Etiquetas",
    "Laura Díaz,341 765 4321,,21/05/1990,vecina",
    "María L.,+52 341 123 4567,,,",
    "Pedro,,PEDRO@x.com,,mayoreo",
    ",3410000000,,,",
    "Luis,123,,,",
    "Repetida,3417654321,,,",
  ].join("\n");
  const plan = planCustomerImport(csv, existing, ["expo"]);
  assert.equal(plan.missingName, false);
  assert.deepEqual(plan.counts, { nuevo: 1, existe: 2, error: 3 });
  const [laura, maria, pedro, sinNombre, luis, repetida] = plan.rows;
  assert.equal(laura.status, "nuevo");
  assert.equal(laura.phone, "3417654321");
  assert.equal(laura.birthDate, "1990-05-21");
  assert.deepEqual(laura.tags, ["vecina", "expo"]);
  assert.equal(maria.status === "existe" && maria.existingId, "c1");
  assert.equal(pedro.status === "existe" && pedro.existingId, "c2");
  assert.equal(sinNombre.status === "error" && sinNombre.error, "Falta el nombre.");
  assert.match(luis.status === "error" ? luis.error : "", /10 dígitos/);
  assert.match(repetida.status === "error" ? repetida.error : "", /repetido en el archivo \(renglón 2\)/);
  // Teléfono de un cliente y email de otro.
  const [choque] = planCustomerImport("Nombre,Teléfono,Email\nChoque,3411234567,pedro@x.com", existing).rows;
  assert.match(choque.status === "error" ? choque.error : "", /fusiónalos primero/);
  assert.equal(planCustomerImport("Teléfono\n341", []).missingName, true);
  assert.throws(() => planCustomerImport("Nombre", []), /no tiene clientes/);
});
