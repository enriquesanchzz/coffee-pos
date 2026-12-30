import "server-only";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";

// Vales de saldo a favor (modelo Voucher): los emite una devolución que se
// resuelve como cambio y se cobran en caja como forma de pago VALE. Se
// gastan por partes; si la venta que los usó se anula, el saldo regresa.

type Tx = Prisma.TransactionClient;

// Sin 0/O ni 1/I/L: el código se dicta o se copia del ticket.
const VOUCHER_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function normalizeVoucherCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export async function issueVoucher(
  tx: Tx,
  data: { amount: Prisma.Decimal; saleReturnId?: string; customerId: string | null }
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let suffix = "";
    for (let i = 0; i < 6; i++) suffix += VOUCHER_ALPHABET[randomInt(VOUCHER_ALPHABET.length)];
    const code = `VALE-${suffix}`;
    const taken = await tx.voucher.findUnique({ where: { code }, select: { id: true } });
    if (taken) continue;
    return tx.voucher.create({
      data: { code, amount: data.amount, balance: data.amount, saleReturnId: data.saleReturnId ?? null, customerId: data.customerId },
    });
  }
  throw new Error("No se pudo generar el código del vale. Vuelve a intentarlo.");
}

export type VoucherPayment = { method: string; amount: number; tipAmount: number; voucherCode?: string };

// Cobra de los vales los renglones VALE de una venta: valida el código y el
// saldo y lo descuenta de forma condicional (dos cajas con el mismo vale: solo
// una gana). Regresa, por renglón, el id del vale (null si no es VALE).
// onlineOrderId: el pedido o apartado que se está cobrando. El vale con lo
// ya pagado de uno abierto solo paga ese (lib/layaways.ts, lib/online-payments.ts).
export async function redeemVoucherPayments(tx: Tx, payments: VoucherPayment[], onlineOrderId?: string): Promise<(string | null)[]> {
  const used = new Set<string>();
  const ids: (string | null)[] = [];
  for (const payment of payments) {
    if (payment.method !== "VALE") {
      ids.push(null);
      continue;
    }
    const code = normalizeVoucherCode(payment.voucherCode ?? "");
    if (!code) throw new Error("Captura el código del vale.");
    if (used.has(code)) throw new Error(`El vale ${code} viene dos veces en los pagos: júntalos en uno.`);
    used.add(code);
    if (!(payment.amount > 0)) throw new Error("El pago con vale debe ser mayor a cero.");
    if (payment.tipAmount > 0) throw new Error("La propina no se puede pagar con vale.");
    const voucher = await tx.voucher.findUnique({ where: { code }, include: { layaway: { select: { id: true, kind: true, folio: true, status: true } } } });
    if (!voucher) throw new Error(`El vale ${code} no existe.`);
    assertVoucherUsable(voucher.layaway, code, onlineOrderId);
    if (voucher.expiresAt && voucher.expiresAt < new Date()) throw new Error(`El vale ${code} ya venció.`);
    const amount = new Prisma.Decimal(payment.amount).toDecimalPlaces(2);
    const claimed = await tx.voucher.updateMany({
      where: { id: voucher.id, balance: { gte: amount } },
      data: { balance: { decrement: amount } },
    });
    if (claimed.count === 0) {
      const fresh = await tx.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
      throw new Error(`Al vale ${code} solo le quedan $${fresh.balance.toFixed(2)}.`);
    }
    ids.push(voucher.id);
  }
  return ids;
}

// Los abonos de un apartado, o el pago en línea de un pedido, se guardan en
// su vale: no se gastan en otra compra mientras siga abierto.
export function assertVoucherUsable(
  order: { id: string; kind: string; folio: string; status: string } | null,
  code: string,
  onlineOrderId?: string
) {
  if (order && (order.status === "NUEVO" || order.status === "LISTO") && order.id !== onlineOrderId) {
    const what = order.kind === "APARTADO" ? "los abonos del apartado" : "el pago en línea del pedido";
    throw new Error(`El vale ${code} guarda ${what} ${order.folio}: se usa al entregarlo.`);
  }
}

// Anular una venta: lo que se pagó con vales vuelve a su saldo.
export async function restoreVoucherPayments(tx: Tx, saleId: string) {
  const payments = await tx.salePayment.findMany({ where: { saleId, method: "VALE", voucherId: { not: null } } });
  for (const payment of payments) {
    await tx.voucher.update({ where: { id: payment.voucherId! }, data: { balance: { increment: payment.amount } } });
  }
}
