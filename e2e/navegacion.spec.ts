import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";
import { ADMIN_MODULES, flatSections, NAV_MODULES, SETTINGS_SECTIONS } from "../lib/navigation";
import { addProduct, db, loginAdmin, loginPin, openMore, PIN } from "./helpers";

// Rediseño, fases 7 y 9: barra de módulos (izquierda desde 768 px, abajo en
// celular) con sus dos modos (vender y administración), el menú de Caja y
// el cambio de empleado.

const nav = (page: Page) => page.getByRole("navigation", { name: "Módulos" });
const cash = (page: Page) => page.getByRole("dialog", { name: "Caja" });

async function withShiftOpenedAt(hoursAgo: number, run: () => Promise<void>) {
  const shift = await db.shift.findFirstOrThrow({ where: { branchId: BRANCH, status: "ABIERTO" }, orderBy: { openedAt: "desc" } });
  await db.shift.update({ where: { id: shift.id }, data: { openedAt: new Date(Date.now() - hoursAgo * 3_600_000) } });
  try {
    await run();
  } finally {
    await db.shift.update({ where: { id: shift.id }, data: { openedAt: shift.openedAt } });
  }
}

test("tablet: barra de 92 px con los cinco módulos, Más y el empleado", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await loginPin(page, PIN.luis);
  expect(await nav(page).boundingBox()).toEqual({ x: 0, y: 0, width: 92, height: 820 });
  for (const name of ["Vender", "Caja", "Pedidos", "Apartados", "Checklists"]) {
    const item = nav(page).getByText(name, { exact: true });
    await expect(item).toBeInViewport();
    expect((await item.locator("xpath=ancestor::*[self::a or self::button][1]").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // Nada de administración, ni el botón para entrar.
  await expect(nav(page).getByText("Más", { exact: true }).filter({ visible: true })).toHaveCount(0);
  await expect(nav(page).getByRole("button", { name: /^Atiende Luis.*Cambiar de empleado$/ })).toBeInViewport();
  await expect(nav(page).getByRole("link", { name: "Vender" })).toHaveAttribute("aria-current", "page");
  // Fuera del POS, Caja y Pedidos llevan a su pantalla.
  await nav(page).getByRole("link", { name: "Apartados" }).click();
  await page.waitForURL("**/apartados");
  await nav(page).getByRole("link", { name: /^Caja/ }).click();
  await page.waitForURL("**/caja");
  await nav(page).getByRole("link", { name: /^Pedidos en línea/ }).click();
  await page.waitForURL("**/pedidos");
});

test("celular: cinco botones abajo; Checklists y el empleado van en Más", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginPin(page, PIN.luis);
  const box = (await nav(page).boundingBox())!;
  expect(box.width).toBe(390);
  expect(box.y + box.height).toBe(844);
  // El aviso de clientes por confirmar puede salir encima de los botones.
  await expect(nav(page).locator('a:visible, button:visible:not([data-testid="registros-barra"])')).toHaveCount(5);
  await expect(page.getByRole("button", { name: /^Ver cuenta/ })).toBeInViewport();
  const more = await openMore(page);
  await expect(more.getByRole("button", { name: /Cambiar de empleado/ })).toBeVisible();
  await more.getByRole("link", { name: "Checklists" }).click();
  await page.waitForURL("**/checklists");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

// Entra a administración desde la venta, como lo haría una persona.
async function enterAdmin(page: Page) {
  await page.goto("/apartados");
  if ((page.viewportSize()?.width ?? 0) >= 768) await nav(page).getByRole("link", { name: "Más: administración" }).click();
  else await (await openMore(page)).getByRole("link", { name: "Administración" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
}

for (const [width, height] of [
  [1180, 820],
  [390, 844],
] as const) {
  // Resumen → módulo → pestaña (o sección de Ajustes) → pantalla: cada
  // enlace existe y está a la vista en la pantalla anterior.
  test(`${width} px: el administrador llega a todas las secciones en tres toques`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await loginAdmin(page);
    await enterAdmin(page);
    const start = width >= 768 ? nav(page) : page.getByRole("region", { name: "Administrar" });
    for (const mod of ADMIN_MODULES.filter((m) => !m.exact)) {
      await expect(start.getByRole("link", { name: mod.label, exact: true })).toHaveAttribute("href", mod.href);
    }
    for (const mod of ADMIN_MODULES.filter((m) => m.children)) {
      await page.goto(mod.href);
      for (const section of mod.children!) {
        // El enlace está en su lista; en celular las pestañas se deslizan.
        const link = page.locator("#contenido").locator(`a[href="${section.href}"]`).first();
        await link.scrollIntoViewIfNeeded();
        await expect(link, section.href).toBeInViewport();
      }
      for (const group of mod.children!.filter((s) => s.children)) {
        await page.goto(group.href);
        const links = page.getByRole("navigation", { name: group.label, exact: true });
        for (const child of group.children!) await expect(links.getByRole("link", { name: child.label, exact: true })).toHaveAttribute("href", child.href);
      }
    }
  });
}

test("tablet: Más cambia la barra a administración y Vender regresa con la cuenta", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await loginAdmin(page);
  await page.goto("/pos");
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await nav(page).getByRole("link", { name: "Más: administración" }).click();
  await page.waitForURL("**/administracion");
  await expect(nav(page).getByRole("link")).toHaveText([/Vender$/, ...ADMIN_MODULES.map((m) => m.label)]);
  await expect(nav(page).getByRole("link", { name: "Resumen" })).toHaveAttribute("aria-current", "page");
  for (const link of await nav(page).getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Una pantalla de Ajustes marca Ajustes, no Resumen.
  await page.goto("/administracion/papelera");
  await expect(nav(page).locator('[aria-current="page"]')).toHaveText("Ajustes");
  await page.goto("/descuentos");
  await expect(nav(page).locator('[aria-current="page"]')).toHaveText("Descuentos");

  await nav(page).getByRole("link", { name: /^Vender/ }).click();
  await page.waitForURL("**/pos");
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(nav(page).getByRole("link", { name: "Checklists" })).toBeVisible();
});

test("en una tablet baja la barra se desplaza y el módulo abierto queda a la vista", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await loginAdmin(page);
  await page.goto("/administracion/ajustes");
  await expect(nav(page).getByRole("link", { name: "Ajustes" })).toBeInViewport({ ratio: 1 });
  await nav(page).getByRole("link", { name: /^Vender/ }).scrollIntoViewIfNeeded();
  await expect(nav(page).getByRole("link", { name: /^Vender/ })).toBeInViewport({ ratio: 1 });
});

test("celular: en administración la barra lleva cinco y lo demás sale de Resumen", async ({ page }) => {
  // Con un registro web pendiente: su aviso llega después y no es un módulo.
  const signup = await db.customer.create({ data: { name: "Registro barra", phone: "5590000001", source: "WEB" } });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAdmin(page);
    await enterAdmin(page);
    await expect(nav(page).getByTestId("registros-barra")).toBeVisible();
    await expect(nav(page).locator('a:visible, button:visible:not([data-testid="registros-barra"])')).toHaveText([/Vender$/, "Resumen", "Ventas", "Productos", "Reportes"]);
    await page.getByRole("region", { name: "Administrar" }).getByRole("link", { name: "Ajustes" }).click();
    await page.waitForURL("**/administracion/ajustes");

    // La pestaña activa queda a la vista aunque sea de las últimas.
    await page.goto("/reportes/conciliacion");
    await expect(page.getByRole("navigation", { name: "Reportes" }).getByRole("link", { name: "Conciliación" })).toBeInViewport({ ratio: 1 });
  } finally {
    await db.customer.delete({ where: { id: signup.id } });
  }
});

test("un cajero no ve ni abre nada de administración", async ({ page }) => {
  test.slow();
  await loginPin(page, PIN.luis);
  await page.goto("/apartados");
  for (const [width, height] of [
    [1180, 820],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    if (width < 768) await openMore(page);
    for (const mod of ADMIN_MODULES) await expect(page.locator(`a[href="${mod.href}"]`), mod.label).toHaveCount(0);
  }
  for (const href of [...ADMIN_MODULES.map((m) => m.href), ...SETTINGS_SECTIONS.map((s) => s.href)]) {
    const response = await page.request.get(href, { maxRedirects: 0 });
    expect(response.status(), href).toBeGreaterThanOrEqual(300);
    expect(response.status(), href).toBeLessThan(400);
  }
});

test("menú de Caja en el POS: movimiento, ticket de apertura y corte", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await loginPin(page, PIN.ana);
  await nav(page).getByRole("button", { name: /^Caja/ }).click();
  await expect(cash(page)).toContainText(/Abierta el .+ por /);
  const axe = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(axe.violations).toEqual([]);

  const before = await db.cashMovement.count();
  await cash(page).getByRole("button", { name: "Movimiento de caja" }).click();
  const movement = page.getByRole("dialog", { name: "Movimiento de caja" });
  await movement.getByRole("button", { name: "Ingreso" }).click();
  await movement.getByLabel("Monto").fill("5");
  await movement.getByLabel("Motivo").fill("Prueba del menú de caja");
  await movement.getByRole("button", { name: /^Registrar ingreso de/ }).click();
  await expect(page.getByText("Ingreso registrado.")).toBeVisible();
  expect(await db.cashMovement.count()).toBe(before + 1);

  await nav(page).getByRole("button", { name: /^Caja/ }).click();
  const [ticket] = await Promise.all([page.waitForEvent("popup"), cash(page).getByRole("link", { name: "Imprimir ticket de apertura" }).click()]);
  await ticket.waitForURL("**/caja/turno/*/apertura");
  await ticket.close();

  // Esc cierra el menú y regresa el foco a su botón.
  await nav(page).getByRole("button", { name: /^Caja/ }).click();
  await page.keyboard.press("Escape");
  await expect(cash(page)).toHaveCount(0);
  await expect(nav(page).getByRole("button", { name: /^Caja/ })).toBeFocused();

  await nav(page).getByRole("button", { name: /^Caja/ }).click();
  await cash(page).getByRole("link", { name: "Hacer corte de caja" }).click();
  await page.waitForURL("**/caja");
});

test("Caja lleva un punto en cualquier pantalla si el turno está vencido", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await withShiftOpenedAt(1, async () => {
    await page.goto("/apartados");
    await expect(nav(page).getByRole("link", { name: "Caja", exact: true })).toBeVisible();
    await expect(page.getByTestId("caja-vencida")).toHaveCount(0);
  });
  await withShiftOpenedAt(24 * 14, async () => {
    await page.goto("/apartados");
    await expect(nav(page).getByRole("link", { name: "Caja (falta el corte)" })).toBeVisible();
    await expect(page.getByTestId("caja-vencida")).toBeVisible();
  });
});

test("cambiar de empleado avisa si hay una cuenta empezada, también fuera del POS", async ({ page }) => {
  await loginPin(page, PIN.ana);
  const employee = nav(page).getByRole("button", { name: /Cambiar de empleado$/ });
  const dialog = page.getByRole("dialog", { name: /^Atiende Ana/ });
  await employee.click();
  await expect(dialog.getByRole("button", { name: "Cambiar de empleado" })).toBeVisible();
  await page.keyboard.press("Escape");

  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await nav(page).getByRole("link", { name: "Apartados" }).click();
  await page.waitForURL("**/apartados");
  await employee.click();
  await expect(dialog.getByText("Hay una cuenta con 1 pieza. Si cambias de empleado, se borra.")).toBeVisible();
  // Cerrar no borra nada.
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await nav(page).getByRole("link", { name: "Vender" }).click();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(1);

  await employee.click();
  await dialog.getByRole("button", { name: "Borrar la cuenta y cambiar" }).click();
  await expect(page.locator("#pin")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("nomada-pos-cart"))).toBeNull();
});

test("sin conexión se avisa en la barra, en tablet y en celular", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await page.route("**/api/health", (route) => route.abort());
  for (const [width, height] of [
    [1180, 820],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/apartados");
    await expect(nav(page).getByText("Sin conexión")).toBeInViewport();
  }
});

// Lo que se sale por la derecha y no se puede alcanzar recorriendo su
// propio contenedor (la página nunca crece: el marco recorta).
function cutOff() {
  const root = document.getElementById("contenido")!;
  const found = new Set<string>();
  if (root.scrollWidth > root.clientWidth + 1) found.add(`página +${root.scrollWidth - root.clientWidth}`);
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("a, button, input, select, textarea, h1, h2, h3, th, td"))) {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.right <= window.innerWidth + 1) continue;
    let parent = el.parentElement;
    while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowX)) parent = parent.parentElement;
    if (!parent || parent.scrollWidth <= parent.clientWidth) found.add(`${el.tagName} ${(el.textContent ?? "").trim().slice(0, 30)}`);
  }
  return Array.from(found);
}

const ROUTES = Array.from(new Set(NAV_MODULES.flatMap((mod) => [mod.href, ...flatSections(mod.children).map((child) => child.href)])));
const PARTS = 4;
for (let part = 0; part < PARTS; part++) {
  test(`ninguna pantalla del menú queda cortada (${part + 1} de ${PARTS})`, async ({ page }) => {
    test.slow();
    await loginAdmin(page);
    const problems: string[] = [];
    for (const route of ROUTES.filter((_, i) => i % PARTS === part)) {
      await page.goto(route);
      await expect(page.locator("#contenido")).toBeVisible();
      for (const [width, height] of [
        [390, 844],
        [768, 1024],
        [1180, 820],
      ]) {
        await page.setViewportSize({ width, height });
        for (const what of await page.evaluate(cutOff)) problems.push(`${route} ${width}px: ${what}`);
      }
    }
    expect(problems).toEqual([]);
  });
}
