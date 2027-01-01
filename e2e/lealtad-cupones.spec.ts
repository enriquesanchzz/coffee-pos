import { expect, test } from "@playwright/test";
import { addProduct, confirmPhone, db, expectSaleRegistered, loginPin, pickOption, PIN } from "./helpers";
import { activateWelcomeCoupons, createWelcomeCoupon } from "../lib/welcome-coupon";
import { customerSubject, issueDueBirthdayCoupons, petSubject } from "../lib/birthdays";

// Cupones en pesos del programa de lealtad: bienvenida de $20 con compra
// mínima de $400, cupón de nivel de importe fijo (una sola vez) y tope en
// pesos del cupón de cumpleaños. Las reglas las valida el servidor.
const BRANCH = "branch-principal";
const RUN = Date.now() % 1000000;
const TAG = `E2E-Cupon-${RUN}`;
const PRODUCT = `Collar ${TAG}`;
const BIG = `Transportadora ${TAG}`;
const TIER = `Nivel Pesos ${RUN}`;
const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

test.describe.serial("Cupones en pesos", () => {
  let customerId: string;
  let customerName: string;
  let welcomeCode: string;
  let tierId: string;

  test.beforeAll(async () => {
    await db.branch.update({
      where: { id: BRANCH },
      data: {
        loyaltyMode: "SEPARADO",
        loyaltyEarnMethodPetShop: "POR_MONTO",
        loyaltyEarnValuePetShop: 50,
        loyaltyResetAtTopLevel: false,
        welcomeCouponPercent: 0,
        welcomeCouponAmount: 20,
        welcomeCouponMinPurchase: 400,
        welcomeCouponValidDays: 30,
      },
    });
    // Nivel de Pet Shop con cupón de $20, guardado como lo guarda la app.
    const tier = await db.loyaltyTier.create({
      data: {
        program: "PET_SHOP",
        name: TIER,
        pointsRequired: 10,
        rewardType: "CUPON_PORCENTAJE",
        rewardPercent: null,
        rewardAmount: 20,
        rewardValidDays: 30,
      },
    });
    tierId = tier.id;
    const category = await db.productCategory.create({ data: { name: `Accesorios ${TAG}`, businessUnit: "PET_SHOP" } });
    for (const [name, price] of [
      [PRODUCT, 300],
      [BIG, 1000],
    ] as const) {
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
    customerName = `Cliente ${TAG}`;
    const customer = await db.customer.create({
      data: { name: customerName, phone: `57${String(RUN).padStart(8, "0")}`, loyaltyCard: { create: {} } },
    });
    customerId = customer.id;
  });

  test.afterAll(async () => {
    await db.loyaltyTier.deleteMany({ where: { id: tierId } });
    await db.product.updateMany({ where: { name: { contains: TAG } }, data: { isActive: false } });
    await db.branch.update({
      where: { id: BRANCH },
      data: { welcomeCouponAmount: 0, welcomeCouponMinPurchase: 0, welcomeCouponPercent: 10, welcomeCouponValidDays: null },
    });
  });

  test("bienvenida: un cupón de $20 por cliente, con compra mínima de $400, activo desde el alta en caja", async () => {
    const coupon = await db.$transaction((tx) => createWelcomeCoupon(tx, customerId, { validated: true }));
    expect(coupon?.type).toBe("MONTO_FIJO");
    expect(coupon?.value.toNumber()).toBe(20);
    expect(coupon?.minPurchase?.toNumber()).toBe(400);
    expect([coupon?.isActive, coupon?.awaitsFirstSale]).toEqual([true, false]);
    expect(Math.round((coupon!.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(30);
    welcomeCode = coupon!.code;
    // Una sola vez por cliente.
    expect(await db.$transaction((tx) => createWelcomeCoupon(tx, customerId, { validated: true }))).toBeNull();
    expect(await db.discountCode.count({ where: { customerId, code: { startsWith: "BIENVENIDA-" } } })).toBe(1);
  });

  test("bienvenida del registro en línea: espera a que caja confirme el teléfono y ahí empieza su vigencia", async () => {
    const web = await db.customer.create({ data: { name: `Web Bienvenida ${RUN}`, source: "WEB" } });
    try {
      const pending = await db.$transaction((tx) => createWelcomeCoupon(tx, web.id, { validated: false }));
      expect([pending?.isActive, pending?.awaitsFirstSale, pending?.expiresAt]).toEqual([false, true, null]);
      const ids = await db.$transaction((tx) => activateWelcomeCoupons(tx, web.id));
      expect(ids).toEqual([pending!.id]);
      const active = await db.discountCode.findUniqueOrThrow({ where: { id: pending!.id } });
      expect([active.isActive, active.awaitsFirstSale]).toEqual([true, false]);
      expect(Math.round((active.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(30);
      // Confirmar otra vez no lo renueva.
      expect(await db.$transaction((tx) => activateWelcomeCoupons(tx, web.id))).toEqual([]);
    } finally {
      await db.discountCode.deleteMany({ where: { customerId: web.id } });
      await db.customer.delete({ where: { id: web.id } });
    }
  });

  test("en Caja la bienvenida no aplica abajo de $400; arriba descuenta $20 y el nivel da su cupón en pesos", async ({ page }) => {
    await loginPin(page, PIN.ana);
    // Primera compra ($300, 6 puntos).
    await pickOption(page.locator("#customer"), customerName, new RegExp(`^${customerName}`));
    await addProduct(page, PRODUCT);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: /^Cobrar \$300\.00/ }).click();
    await expectSaleRegistered(page);
    expect(await db.loyaltyTierGrant.count({ where: { customerId, tierId } })).toBe(0);

    await page.goto("/pos");
    await pickOption(page.locator("#customer"), customerName, new RegExp(`^${customerName}`));
    await addProduct(page, PRODUCT);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await confirmPhone(page.getByTestId("recompensas-cliente"), `57${String(RUN).padStart(8, "0")}`);
    await page.getByRole("button", { name: /^Cupón o descuento/ }).click();
    await page.getByRole("button", { name: new RegExp(welcomeCode) }).click();
    await expect(page.getByText("Este cupón es para compras desde $400.00; esta cuenta lleva $300.00.")).toBeVisible();
    await page.getByRole("button", { name: "Atrás" }).click();

    await addProduct(page, PRODUCT);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await expect(page.getByText(/Válido — \$20\.00 · compra mínima \$400, descuento de \$20\.00/)).toBeVisible();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: /^Cobrar \$580\.00/ }).click();
    await expectSaleRegistered(page);

    const sale = await db.sale.findFirstOrThrow({ where: { customerId }, orderBy: { createdAt: "desc" } });
    expect(sale.total.toNumber()).toBe(580);
    expect(sale.discountTotal.toNumber()).toBe(20);
    expect((await db.discountCode.findUniqueOrThrow({ where: { code: welcomeCode } })).usedAt).not.toBeNull();

    // 6 + 11 puntos (1 por cada $50 de $580): cruza el nivel de 10 y recibe $20 en Pet Shop.
    const grant = await db.loyaltyTierGrant.findFirstOrThrow({ where: { customerId, tierId }, include: { discountCode: true } });
    expect(grant.discountCode?.type).toBe("MONTO_FIJO");
    expect(grant.discountCode?.value.toNumber()).toBe(20);
    expect(grant.discountCode?.businessUnit).toBe("PET_SHOP");
    // Pide la compra mínima para pagar con puntos en Pet Shop (términos).
    const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
    expect(grant.discountCode?.minPurchase?.toNumber() ?? 0).toBe(branch.loyaltyRedeemMinPetShop.toNumber());
    const days = (grant.discountCode!.expiresAt!.getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(30);
  });

  test("cumpleaños con tope: el 5% de $1,000 descuenta $30 y el nivel no se vuelve a entregar", async ({ page }) => {
    const birthday = await db.discountCode.create({
      data: {
        code: `CUMPLE-${RUN}`,
        type: "PORCENTAJE",
        value: 5,
        maxDiscount: 30,
        businessUnit: "PET_SHOP",
        customerId,
        category: "CLIENTE_ESPECIFICO",
      },
    });
    await loginPin(page, PIN.ana);
    await pickOption(page.locator("#customer"), customerName, new RegExp(`^${customerName}`));
    await addProduct(page, BIG);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await confirmPhone(page.getByTestId("recompensas-cliente"), `57${String(RUN).padStart(8, "0")}`);
    await page.getByRole("button", { name: /^Cupón o descuento/ }).click();
    await page.getByRole("button", { name: new RegExp(birthday.code) }).click();
    await expect(page.getByText(/Válido — 5% en Pet Shop \(máx\. \$30\), descuento de \$30\.00/)).toBeVisible();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: /^Cobrar \$970\.00/ }).click();
    await expectSaleRegistered(page);

    const sale = await db.sale.findFirstOrThrow({ where: { customerId }, orderBy: { createdAt: "desc" } });
    expect(sale.discountTotal.toNumber()).toBe(30);
    expect(await db.loyaltyTierGrant.count({ where: { customerId, tierId } })).toBe(1);
  });

  test("el cupón de nivel en pesos no pasa del subtotal de su negocio", async ({ page }) => {
    const grant = await db.loyaltyTierGrant.findFirstOrThrow({ where: { customerId, tierId }, include: { discountCode: true } });
    // Se deja en $500 para que la cuenta de $300 no alcance.
    await db.discountCode.update({ where: { id: grant.discountCodeId! }, data: { value: 500 } });
    await loginPin(page, PIN.ana);
    await pickOption(page.locator("#customer"), customerName, new RegExp(`^${customerName}`));
    await addProduct(page, PRODUCT);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await confirmPhone(page.getByTestId("recompensas-cliente"), `57${String(RUN).padStart(8, "0")}`);
    await page.getByRole("button", { name: /^Cupón o descuento/ }).click();
    await page.getByRole("button", { name: new RegExp(grant.discountCode!.code) }).click();
    await expect(page.getByText("Este cupón de $500.00 es mayor que esta cuenta ($300.00): agrega más productos.")).toBeVisible();
  });

  test("cupones de cumpleaños con su tope: $30 del cliente y $50 por mascota", async () => {
    await db.branch.update({
      where: { id: BRANCH },
      data: {
        birthdayCustomerPercent: 5,
        birthdayPetPercent: 5,
        birthdayCustomerMaxDiscount: 30,
        birthdayPetMaxDiscount: 50,
        birthdayCouponValidDays: 30,
        birthdayLeadDays: 15,
      },
    });
    try {
      const owner = await db.customer.create({
        data: { name: `Festejada ${TAG}`, birthDate: day("1990-08-20"), loyaltyCard: { create: {} } },
      });
      const pet = await db.pet.create({ data: { customerId: owner.id, name: `Firulais ${RUN}`, birthDate: day("2021-08-20") } });
      await issueDueBirthdayCoupons(new Date("2026-08-20T18:00:00Z"));
      const grants = await db.birthdayGrant.findMany({
        where: { subjectKey: { in: [customerSubject(owner.id), petSubject(pet.id)] } },
        include: { discountCode: true },
      });
      const own = grants.find((g) => g.petId === null)?.discountCode;
      const forPet = grants.find((g) => g.petId === pet.id)?.discountCode;
      expect(own?.value.toNumber()).toBe(5);
      expect(own?.maxDiscount?.toNumber()).toBe(30);
      expect(forPet?.value.toNumber()).toBe(5);
      expect(forPet?.maxDiscount?.toNumber()).toBe(50);
    } finally {
      await db.branch.update({
        where: { id: BRANCH },
        data: {
          birthdayCustomerPercent: 0,
          birthdayPetPercent: 0,
          birthdayCustomerMaxDiscount: null,
          birthdayPetMaxDiscount: null,
          birthdayCouponValidDays: 7,
          birthdayLeadDays: 30,
        },
      });
    }
  });
});
