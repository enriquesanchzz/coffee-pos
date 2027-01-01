import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";
import { NAV_MODULES } from "../lib/navigation";
import { addProduct, db, loginAdmin, loginPin, openMore, PIN } from "./helpers";

// Rediseño, fase 7: barra de módulos (izquierda desde 768 px, abajo en
// celular), "Más" con lo demás, el menú de Caja y el cambio de empleado.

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
  for (const name of ["Vender", "Caja", "Pedidos", "Apartados", "Checklists", "Más"]) {
    const item = nav(page).getByText(name, { exact: true });
    await expect(item).toBeInViewport();
    expect((await item.locator("xpath=ancestor::*[self::a or self::button][1]").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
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

for (const [width, height] of [
  [1180, 820],
  [390, 844],
] as const) {
  test(`${width} px: el administrador llega a todos los módulos y secciones`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loginAdmin(page);
    const more = await openMore(page);
    for (const mod of NAV_MODULES.filter((m) => m.adminOnly)) {
      await expect(more.locator(`a[href="${mod.href}"]`).first()).toHaveText(mod.label);
      if (!mod.children) continue;
      const toggle = more.getByRole("button", { name: `Secciones de ${mod.label}` });
      if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
      for (const child of mod.children) {
        await expect(more.getByRole("link", { name: child.label, exact: true }).and(more.locator(`[href="${child.href}"]`)).first()).toBeVisible();
      }
    }
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').include('nav[aria-label="Módulos"]').analyze();
    expect(axe.violations).toEqual([]);
    await more.getByRole("link", { name: "Proveedores" }).click();
    await page.waitForURL("**/compras/proveedores");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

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

const ROUTES = Array.from(new Set(NAV_MODULES.flatMap((mod) => [mod.href, ...(mod.children ?? []).map((child) => child.href)])));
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
