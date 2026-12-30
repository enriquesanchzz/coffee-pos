import "server-only";
import type { PaymentMethod, Prisma, SaleStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { DELIVERY_PRODUCT_ID } from "./online-store";
import { variantLabel } from "./coupon-label";
import { saleFolio } from "./folio";
import type { ReturnableItem } from "./return-math";

type Db = Prisma.TransactionClient | typeof prisma;

// Por qué un renglón no se puede devolver (null = sí se puede).
export type NotReturnableReason = "ENVIO" | "SEGUNDA_MANO" | null;

export type ReturnSaleItem = ReturnableItem & {
  productName: string;
  variantName: string;
  comboName: string | null;
  // Pieza de reventa (tiene artículo de inventario propio): por omisión
  // regresa al inventario. Lo preparado (bebidas, alimentos) por omisión es
  // merma.
  resale: boolean;
  notReturnable: NotReturnableReason;
};

export type ReturnHistoryEntry = {
  id: string;
  createdAt: string;
  employeeName: string;
  authorizedByName: string;
  reason: string;
  refundMethod: PaymentMethod;
  refundAmount: number;
  voucherCode: string | null;
  items: { description: string; quantity: number; amount: number; restock: boolean }[];
};

export type SaleForReturn = {
  id: string;
  folio: string;
  status: SaleStatus;
  createdAt: string;
  customerName: string | null;
  subtotal: number;
  total: number;
  tipAmount: number;
  alreadyRefunded: number;
  paymentMethods: PaymentMethod[];
  items: ReturnSaleItem[];
  returns: ReturnHistoryEntry[];
};

function itemDescription(item: {
  productVariant: (Parameters<typeof variantLabel>[0] & { product: { name: string } }) | null;
  combo: { name: string } | null;
}) {
  const product = item.productVariant?.product.name ?? item.combo?.name ?? "(producto eliminado)";
  const variant = item.productVariant ? variantLabel(item.productVariant) : "";
  return variant ? `${product} (${variant})` : product;
}

export async function getSaleForReturn(db: Db, saleId: string): Promise<SaleForReturn | null> {
  const sale = await db.sale.findUnique({
    where: { id: saleId },
    include: {
      customer: { select: { name: true } },
      payments: { select: { method: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          productVariant: { include: { product: { select: { name: true, condition: true, isKit: true } } } },
          combo: { select: { name: true } },
          returnItems: { select: { quantity: true } },
        },
      },
      returns: {
        orderBy: { createdAt: "asc" },
        include: {
          employee: { select: { name: true } },
          authorizedBy: { select: { name: true } },
          voucher: { select: { code: true } },
          items: {
            include: {
              saleItem: { include: { productVariant: { include: { product: { select: { name: true } } } }, combo: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!sale) return null;

  return {
    id: sale.id,
    folio: saleFolio(sale.id),
    status: sale.status,
    createdAt: sale.createdAt.toISOString(),
    customerName: sale.customer?.name ?? null,
    subtotal: sale.subtotal.toNumber(),
    total: sale.total.toNumber(),
    tipAmount: sale.tipAmount.toNumber(),
    alreadyRefunded: sale.returns.reduce((sum, r) => sum + r.refundAmount.toNumber(), 0),
    paymentMethods: [...new Set(sale.payments.map((p) => p.method))],
    items: sale.items.map((item) => {
      const notReturnable: NotReturnableReason =
        item.productVariant?.productId === DELIVERY_PRODUCT_ID
          ? "ENVIO"
          : item.productVariant?.product.condition
            ? "SEGUNDA_MANO"
            : null;
      return {
        id: item.id,
        quantity: item.quantity,
        lineTotal: item.lineTotal.toNumber(),
        returnedBefore: item.returnItems.reduce((sum, r) => sum + r.quantity, 0),
        returnable: notReturnable === null,
        undiscounted: notReturnable === "ENVIO" && sale.discountCodeId !== null,
        notReturnable,
        productName: item.productVariant?.product.name ?? "(producto eliminado)",
        variantName: item.productVariant ? variantLabel(item.productVariant) : "",
        comboName: item.combo?.name ?? null,
        // Un kit regresa sus piezas al inventario (o a merma).
        resale: Boolean(item.productVariant?.stockItemId || item.productVariant?.product.isKit),
      };
    }),
    returns: sale.returns.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      employeeName: r.employee.name,
      authorizedByName: r.authorizedBy.name,
      reason: r.reason,
      refundMethod: r.refundMethod,
      refundAmount: r.refundAmount.toNumber(),
      voucherCode: r.voucher?.code ?? null,
      items: r.items.map((ri) => ({
        description: itemDescription(ri.saleItem),
        quantity: ri.quantity,
        amount: ri.amount.toNumber(),
        restock: ri.restock,
      })),
    })),
  };
}

// Folio del ticket (últimos 8 caracteres del id) → venta. Solo ventas de la
// sucursal y de los últimos `days` días, más recientes primero.
export async function findSaleIdByFolio(db: Db, branchId: string, folio: string, since: Date) {
  const clean = folio.trim().toLowerCase().replace(/^#/, "");
  if (!/^[a-z0-9]{8}$/.test(clean)) return null;
  const sale = await db.sale.findFirst({
    where: { branchId, id: { endsWith: clean }, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return sale?.id ?? null;
}
