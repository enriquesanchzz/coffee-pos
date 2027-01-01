import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { addProduct, confirmPhone, db, loginPin, PIN, pickOption } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Puntos y cupones al cobrar: primero se confirma al cliente con su celular
// o con el QR de su tarjeta (components/pos/customer-confirm.tsx).
const RUN = String(Date.now() % 1_000_000).padStart(6, "0");
const BED = `Cama QR ${RUN}`;
const BONE = `Hueso QR ${RUN}`;
const OWNER = { name: `Brenda QR ${RUN}`, phone: `5510${RUN}` };
const OTHER = { name: `Otra QR ${RUN}`, phone: `5520${RUN}` };
const NO_PHONE = `Sincel QR ${RUN}`;
const COUPON = `QR-${RUN}`;
let ownerCode = "";
let otherCode = "";
let noPhoneCode = "";
const customerIds: string[] = [];
let settings: Record<string, unknown> = {};

test.beforeAll(async () => {
  const before = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  const wanted = {
    loyaltyMode: "SEPARADO" as const,
    loyaltyPointValue: 1,
    loyaltyRedeemEnabledPetShop: true,
    loyaltyRedeemMinPetShop: 200,
    loyaltyRedeemPercentPetShop: 5,
    loyaltyRedeemMaxPetShop: 100,
  };
  settings = Object.fromEntries(Object.keys(wanted).map((key) => [key, before[key as keyof typeof before]]));
  await db.branch.update({ where: { id: BRANCH }, data: wanted });
  const category = await db.productCategory.create({ data: { name: `Camas QR ${RUN}`, businessUnit: "PET_SHOP" } });
  for (const [name, price] of [[BED, 1000], [BONE, 50]] as const) {
    await db.product.create({
      data: {
        name,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        branchProducts: { create: { branchId: BRANCH } },
        variants: { create: { name: "Única", price } },
      },
    });
  }
  const create = async (name: string, phone: string | null) => {
    const customer = await db.customer.create({
      data: { name, phone, loyaltyCard: { create: {} } },
      include: { loyaltyCard: true },
    });
    customerIds.push(customer.id);
    await db.loyaltyBalance.create({ data: { customerId: customer.id, program: "PET_SHOP", available: 300 } });
    await db.loyaltyWalletEntry.create({
      data: { customerId: customer.id, program: "PET_SHOP", points: 300, reason: "AJUSTE", note: "e2e" },
    });
    return customer;
  };
  const owner = await create(OWNER.name, OWNER.phone);
  ownerCode = owner.loyaltyCard!.code!;
  otherCode = (await create(OTHER.name, OTHER.phone)).loyaltyCard!.code!;
  noPhoneCode = (await create(NO_PHONE, null)).loyaltyCard!.code!;
  await db.discountCode.create({
    data: { code: COUPON, type: "MONTO_FIJO", value: 30, customerId: owner.id, businessUnit: "PET_SHOP" },
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: settings });
  await db.product.updateMany({ where: { name: { in: [BED, BONE] } }, data: { isActive: false } });
  await db.discountCode.updateMany({ where: { code: COUPON }, data: { isActive: false } });
});

const strip = (page: Page) => page.getByTestId("recompensas-cliente");
const received = (page: Page) => page.getByLabel("Recibido", { exact: true });
const totalNow = (page: Page) => page.getByRole("button", { name: /^Total a cobrar/ });

async function startCheckout(page: Page, customer: string, product = BED) {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, product);
  // En celular la cuenta se abre desde su barra.
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: /Ver cuenta|Cuenta/ }).last().click();
  await pickOption(page.locator("#customer"), customer, new RegExp(`^${customer}`));
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exacto" })).toBeEnabled();
}

// Cámara de mentira que enseña un QR de verdad. null: sin permiso.
async function fakeCamera(page: Page, text: string | null) {
  const image = text && (await QRCode.toDataURL(text, { width: 400, margin: 4 }));
  await page.evaluate((src) => {
    const w = window as unknown as { __tracks: MediaStreamTrack[]; __asked: unknown };
    w.__tracks = [];
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async (constraints: unknown) => {
          w.__asked = constraints;
          if (!src) throw new DOMException("sin permiso", "NotAllowedError");
          const img = new Image();
          img.src = src;
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 480;
          const draw = () => {
            const context = canvas.getContext("2d")!;
            context.fillStyle = "#777";
            context.fillRect(0, 0, 640, 480);
            context.drawImage(img, 120, 40);
          };
          draw();
          setInterval(draw, 50);
          const stream = canvas.captureStream(20);
          w.__tracks.push(...stream.getTracks());
          return stream;
        },
      },
    });
  }, image);
}
const cameraOff = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const tracks = (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks;
        return tracks.length > 0 && tracks.every((t) => t.readyState === "ended");
      })
    )
    .toBe(true);

// Lector físico: teclas seguidas y Enter.
const scan = (page: Page, text: string) =>
  page.evaluate((code) => {
    const target = document.activeElement ?? document.body;
    for (const key of [...code, "Enter"]) {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
  }, text);

test("celular: otro número no confirma; con +52 y espacios sí", async ({ page }) => {
  await startCheckout(page, OWNER.name);
  await expect(strip(page)).toContainText("¿Es Brenda?");
  await expect(strip(page)).not.toContainText("300");
  await expect(strip(page).getByRole("button", { name: /^Usar/ })).toHaveCount(0);

  await confirmPhone(strip(page), "5599999999");
  await expect(strip(page).getByRole("alert")).toContainText("Ese celular no coincide");
  await expect(strip(page).getByRole("button", { name: /^Usar/ })).toHaveCount(0);
  // Escribir aquí no captura dinero ni cobra.
  await strip(page).getByRole("textbox").press("Enter");
  await expect(page.locator("[data-receipt]")).toHaveCount(0);

  const { phone } = OWNER;
  await strip(page).getByRole("textbox").fill(`+52 ${phone.slice(0, 2)} ${phone.slice(2, 6)} ${phone.slice(6)}`);
  await expect(page.getByTestId("saldo-puntos")).toHaveText("300 puntos");
});

test("puntos y cupón: uno a la vez, se quitan al tocar otra vez y se vuelve a capturar lo recibido", async ({ page }) => {
  await startCheckout(page, OWNER.name);
  await confirmPhone(strip(page), OWNER.phone);
  const points = strip(page).getByRole("button", { name: "Usar $50.00 en puntos" });
  const coupon = strip(page).getByRole("button", { name: new RegExp(COUPON) });
  const applied = page.getByTestId("descuento-aplicado");

  await page.getByRole("button", { name: "Exacto" }).click();
  await expect(page.getByRole("button", { name: "Cobrar $1,000.00 en efectivo" })).toBeEnabled();
  await points.click();
  await expect(points).toHaveAttribute("aria-pressed", "true");
  await expect(applied).toContainText("Puntos−$50.00");
  await expect(totalNow(page)).toContainText("$950.00");
  await expect(page.getByTestId("saldo-puntos")).toHaveText("Le quedan 250 puntos");
  await expect(page.getByRole("button", { name: /^Faltan \$950\.00/ })).toBeVisible();

  await coupon.click();
  await expect(points).toHaveAttribute("aria-pressed", "false");
  await expect(applied).toContainText("−$30.00");
  await expect(totalNow(page)).toContainText("$970.00");
  await coupon.click();
  await expect(applied).toHaveCount(0);
  await expect(totalNow(page)).toContainText("$1,000.00");

  await points.click();
  await expect(totalNow(page)).toContainText("$950.00");
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $950.00 en efectivo" }).click();
  const receipt = page.locator("[data-receipt]");
  await expect(receipt).toContainText("Venta registrada");
  await expect(receipt.getByTestId("puntos-usados")).toHaveText("Usó 50 puntos");
  await expect(receipt).toContainText("$950.00");
  const sale = await db.sale.findFirstOrThrow({ where: { customerId: customerIds[0] }, orderBy: { createdAt: "desc" } });
  expect([sale.total.toNumber(), sale.pointsRedeemed]).toEqual([950, 50]);
  await page.goto(`/pos/ticket/${sale.id}`);
  await expect(page.getByText("$950.00").first()).toBeVisible();
});

test("debajo del mínimo: se ve el saldo y el motivo, sin botón de puntos", async ({ page }) => {
  await startCheckout(page, OTHER.name, BONE);
  await confirmPhone(strip(page), OTHER.phone);
  await expect(page.getByTestId("saldo-puntos")).toContainText(/300 puntos\. .*\$200/);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
});

test("QR: la tarjeta de otro no confirma; la suya sí, y la cámara se apaga", async ({ page }) => {
  await startCheckout(page, OTHER.name);
  await fakeCamera(page, `https://patadeperro.club/lealtad/${ownerCode}`);
  await strip(page).getByRole("button", { name: "Escanear QR" }).click();
  const dialog = page.getByRole("dialog", { name: "QR de su tarjeta" });
  await expect(dialog.getByRole("status")).toHaveText("Esa tarjeta es de otro cliente");
  await expect(dialog).not.toContainText("Brenda");
  await cameraOff(page);
  expect(await page.evaluate(() => (window as unknown as { __asked: unknown }).__asked)).toMatchObject({
    video: { facingMode: { ideal: "environment" } },
  });

  await fakeCamera(page, `https://patadeperro.club/lealtad/${otherCode}`);
  await dialog.getByRole("button", { name: "Escanear otra vez" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("saldo-puntos")).toHaveText("300 puntos");
  await expect(page.getByTestId("cliente-chip")).toContainText(OTHER.name);
  await cameraOff(page);
});

test("QR: cancelar apaga la cámara; sin permiso se puede usar su celular", async ({ page }) => {
  await startCheckout(page, OTHER.name);
  await fakeCamera(page, "WIFI:S:Cafe;T:WPA;P:1234;;");
  await strip(page).getByRole("button", { name: "Escanear QR" }).click();
  const dialog = page.getByRole("dialog", { name: "QR de su tarjeta" });
  await expect(dialog.getByLabel("Cámara")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await cameraOff(page);
  await expect(strip(page)).toContainText("¿Es Otra?");

  await fakeCamera(page, null);
  await strip(page).getByRole("button", { name: "Escanear QR" }).click();
  await expect(dialog.getByRole("status")).toHaveText("No se pudo abrir la cámara");
  await dialog.getByRole("button", { name: "Usar su celular" }).click();
  await strip(page).getByRole("textbox").fill(OTHER.phone);
  await expect(page.getByTestId("saldo-puntos")).toHaveText("300 puntos");
});

test("sin celular solo se ofrece el QR, y el lector físico también sirve sin tocar la cuenta", async ({ page }) => {
  await startCheckout(page, NO_PHONE);
  await expect(strip(page).getByRole("button", { name: "Celular" })).toHaveCount(0);
  await fakeCamera(page, null);
  await strip(page).getByRole("button", { name: "Escanear QR" }).click();
  const dialog = page.getByRole("dialog", { name: "QR de su tarjeta" });
  await expect(dialog.getByRole("button", { name: "Usar su celular" })).toHaveCount(0);
  await scan(page, otherCode);
  await expect(dialog.getByRole("status")).toHaveText("Esa tarjeta es de otro cliente");
  await scan(page, noPhoneCode);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("saldo-puntos")).toHaveText("300 puntos");
  await expect(totalNow(page)).toContainText("$1,000.00");
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(received(page)).toHaveValue("");
});

for (const size of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1180, height: 820 }]) {
  test(`${size.width} px: la franja no crece, sus botones miden 44 px y nada se sale de la pantalla`, async ({ page }) => {
    await page.setViewportSize(size);
    await startCheckout(page, OWNER.name);
    const height = async () => Math.round((await strip(page).boundingBox())!.height);
    const check = async () => {
      for (const button of await strip(page).getByRole("button").all()) {
        const box = (await button.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    };
    const first = await height();
    await check();
    await confirmPhone(strip(page), "5599999999");
    await expect(strip(page).getByRole("alert")).toBeVisible();
    expect(await height()).toBe(first);
    await check();
    await strip(page).getByRole("textbox").fill(OWNER.phone);
    await strip(page).getByRole("button", { name: /en puntos$/ }).click();
    await expect(page.getByTestId("saldo-puntos")).toContainText("Le quedan");
    expect(await height()).toBe(first);
    await check();
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="recompensas-cliente"]').analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });
}
