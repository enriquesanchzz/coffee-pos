import { expect, test } from "@playwright/test";
import { Prisma } from "@prisma/client";
import { addProduct, db, expectSaleRegistered, loginPin, PIN, pickOption } from "./helpers";
import { revertSalePoints } from "../lib/loyalty-points";
import { deductReturnWallet, redemptionForSale } from "../lib/loyalty-wallet";
import { validateAndConsumeDiscountCode } from "../lib/discount-rules";

// Saldo canjeable de lealtad (lib/loyalty-wallet.ts): pagar con puntos en
// Caja con sus topes, puntos ganados sin contar lo pagado con puntos,
// exclusiones, y reversa al anular o devolver.
const BRANCH = "branch-principal";
const RUN = Date.now() % 1000000;
const PRODUCT = `Cama Canje E2E ${RUN}`;
const EXCLUDED = `Croquetas Excluidas E2E ${RUN}`;

test.describe.serial("Canje de puntos", () => {
  let customerId: string;
  let customerName: string;
  let saleId: string;
  let excludedCategoryId: string;

  test.beforeAll(async () => {
    await db.branch.update({
      where: { id: BRANCH },
      data: {
        loyaltyMode: "SEPARADO",
        loyaltyEarnMethodPetShop: "POR_MONTO",
        loyaltyEarnValuePetShop: 50,
        loyaltyPointValue: 1,
        loyaltyRedeemEnabledPetShop: true,
        loyaltyRedeemMinPetShop: 200,
        loyaltyRedeemPercentPetShop: 5,
        loyaltyRedeemMaxPetShop: 100,
      },
    });
    const category = await db.productCategory.create({ data: { name: `Camas Canje E2E ${RUN}`, businessUnit: "PET_SHOP" } });
    await db.product.create({
      data: {
        name: PRODUCT,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        branchProducts: { create: { branchId: BRANCH } },
        variants: { create: { name: "Única", price: 1000 } },
      },
    });
    const excluded = await db.productCategory.create({
      data: { name: `Alimento Canje E2E ${RUN}`, businessUnit: "PET_SHOP", loyaltyEarnPercent: 0 },
    });
    excludedCategoryId = excluded.id;
    await db.product.create({
      data: {
        name: EXCLUDED,
        categoryId: excluded.id,
        type: "REVENTA_DIRECTA",
        branchProducts: { create: { branchId: BRANCH } },
        variants: { create: { name: "Única", price: 800 } },
      },
    });
    customerName = `Canje E2E ${RUN}`;
    const customer = await db.customer.create({
      data: { name: customerName, phone: `56${String(RUN).padStart(8, "0")}`, loyaltyCard: { create: {} } },
    });
    customerId = customer.id;
    await db.loyaltyBalance.create({ data: { customerId, program: "PET_SHOP", available: 300 } });
    await db.loyaltyWalletEntry.create({ data: { customerId, program: "PET_SHOP", points: 300, reason: "AJUSTE", note: "e2e" } });
  });

  test.afterAll(async () => {
    await db.product.updateMany({ where: { name: { in: [PRODUCT, EXCLUDED] } }, data: { isActive: false } });
  });

  test("en Caja se ve el saldo y solo se usa el 5% de la compra", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await pickOption(page.locator("#customer"), customerName, new RegExp(`^${customerName}`));
    await page.getByTestId("confirmar-cliente").getByRole("button").click();
    await addProduct(page, PRODUCT);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await page.getByRole("button", { name: /^Cupón o descuento/ }).click();
    const saldo = page.getByTestId("saldo-puntos");
    await expect(saldo).toContainText("300 pts ($300.00)");
    await expect(saldo).toContainText("En esta compra puede usar $50.00 (50 pts)");
    await page.getByRole("button", { name: "Usar $50.00 en puntos" }).click();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: /^Cobrar \$950\.00/ }).click();
    await expectSaleRegistered(page);

    const sale = await db.sale.findFirstOrThrow({ where: { customerId }, orderBy: { createdAt: "desc" } });
    saleId = sale.id;
    expect(sale.total.toNumber()).toBe(950);
    expect(sale.pointsRedeemed).toBe(50);
    expect(sale.pointsDiscount.toNumber()).toBe(50);
    // 300 − 50 usados + 19 ganados (sobre $950, no sobre $1,000).
    const balance = await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } });
    expect(balance.available).toBe(269);
    // El progreso de nivel no baja por usar puntos.
    expect(balance.points).toBe(19);
    const entries = await db.loyaltyWalletEntry.findMany({ where: { saleId } });
    expect(entries.map((e) => [e.reason, e.points]).sort()).toEqual([
      ["CANJE", -50],
      ["GANADO", 19],
    ]);
  });

  test("el servidor no combina puntos con cupón ni descuento manual", async () => {
    const lines = [{ productVariantId: null, businessUnit: "PET_SHOP" as const, lineTotal: 1000, discountable: true }];
    await expect(
      db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true, discountCodeId: "x" }, customerId, lines))
    ).rejects.toThrow(/no se combinan/);
    await expect(
      db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true, manualDiscount: {} }, customerId, lines))
    ).rejects.toThrow(/no se combinan/);
    await expect(db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true }, null, lines))).rejects.toThrow(/cliente/);
    // Menos de la compra mínima: el servidor lo rechaza aunque la pantalla lo pidiera.
    const small = [{ ...lines[0], lineTotal: 150 }];
    await expect(db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true }, customerId, small))).rejects.toThrow(/desde \$200/);
    // Con más saldo, el tope de $100 se respeta.
    const big = [{ ...lines[0], lineTotal: 10_000 }];
    const quote = await db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true }, customerId, big));
    expect(quote?.amount).toBe(100);
  });

  test("productos excluidos no dan puntos ni se pagan con puntos", async () => {
    const variant = await db.productVariant.findFirstOrThrow({ where: { product: { name: EXCLUDED } } });
    const lines = [{ productVariantId: variant.id, businessUnit: "PET_SHOP" as const, lineTotal: 800, discountable: true }];
    await expect(db.$transaction((tx) => redemptionForSale(tx, { redeemPoints: true }, customerId, lines))).rejects.toThrow(
      /no tiene productos que se puedan pagar con puntos|desde/
    );
    expect((await db.productCategory.findUniqueOrThrow({ where: { id: excludedCategoryId } })).loyaltyEarnPercent).toBe(0);
  });

  test("devolución parcial quita los puntos ganados en proporción", async () => {
    const before = await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } });
    // La mitad devuelta: 19 ganados → se quitan 10 (hacia arriba).
    await db.$transaction((tx) => deductReturnWallet(tx, saleId, customerId, 0.5));
    // Repetirlo no quita de más.
    await db.$transaction((tx) => deductReturnWallet(tx, saleId, customerId, 0.5));
    const after = await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } });
    expect(after.available).toBe(before.available - 10);
  });

  test("anular la venta regresa los puntos usados y quita los ganados, una sola vez", async () => {
    await db.$transaction((tx) => revertSalePoints(tx, saleId, customerId));
    await db.$transaction((tx) => revertSalePoints(tx, saleId, customerId));
    const balance = await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } });
    expect(balance.available).toBe(300);
    const net = await db.loyaltyWalletEntry.aggregate({ where: { saleId }, _sum: { points: true } });
    expect(net._sum.points).toBe(0);
  });

  test("dos cobros a la vez no gastan el mismo saldo", async () => {
    await db.loyaltyBalance.update({ where: { customerId_program: { customerId, program: "PET_SHOP" } }, data: { available: 60 } });
    const quote = await db.$transaction((tx) =>
      redemptionForSale(tx, { redeemPoints: true }, customerId, [
        { productVariantId: null, businessUnit: "PET_SHOP", lineTotal: 1000, discountable: true },
      ])
    );
    expect(quote?.points).toBe(50);
    // Otro cobro ya usó 50 de los 60: el segundo canje con la misma cotización falla.
    const { recordRedemption } = await import("../lib/loyalty-wallet");
    const sales = await db.sale.findMany({ where: { customerId }, take: 1 });
    await db.$transaction((tx) => recordRedemption(tx, sales[0].id, customerId, quote!.quotes));
    await expect(db.$transaction((tx) => recordRedemption(tx, sales[0].id, customerId, quote!.quotes))).rejects.toThrow(
      /saldo de puntos cambió/
    );
    const balance = await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } });
    expect(balance.available).toBe(10);
  });

  test("dos cobros a la vez no usan el mismo cupón", async () => {
    const code = await db.discountCode.create({
      data: { code: `NIVEL-C${RUN}`, type: "MONTO_FIJO", value: 30, customerId, businessUnit: "PET_SHOP" },
    });
    const d = (n: number) => new Prisma.Decimal(n);
    const lines = [
      { productVariantId: null, businessUnit: "PET_SHOP" as const, unitPrice: d(1000), variantPrice: d(1000), lineTotal: d(1000), discountable: true },
    ];
    const pay = () =>
      db.$transaction((tx) => validateAndConsumeDiscountCode(tx, { discountCodeId: code.id, customerId, lines }));
    const results = await Promise.allSettled([pay(), pay(), pay()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect(String((r as PromiseRejectedResult).reason)).toMatch(/ya se usó/);
    }
    await expect(pay()).rejects.toThrow(/ya se usó/);
    await db.discountCode.delete({ where: { id: code.id } });
  });
});
