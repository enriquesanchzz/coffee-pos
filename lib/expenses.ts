import "server-only";
import type { BusinessUnit, ExpenseCategory, PaymentMethod } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { dateKeyToDb, dbDateToKey, EXPENSE_CATEGORIES } from "./expense-shared";

export type ExpenseRow = {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  businessUnit: BusinessUnit | null;
  isFixed: boolean;
  fromCashRegister: boolean;
  createdByName: string;
};

export type ExpenseTotals = {
  total: number;
  byCategory: { category: ExpenseCategory; total: number }[];
  byUnit: Record<BusinessUnit | "COMPARTIDO", number>;
};

function totalsOf(rows: { category: ExpenseCategory; amount: number; businessUnit: BusinessUnit | null }[]): ExpenseTotals {
  const byCategory = new Map<ExpenseCategory, number>();
  const byUnit: ExpenseTotals["byUnit"] = { CAFE: 0, PET_SHOP: 0, COMPARTIDO: 0 };
  let total = 0;
  for (const row of rows) {
    total += row.amount;
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.amount);
    byUnit[row.businessUnit ?? "COMPARTIDO"] += row.amount;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    total: round(total),
    byCategory: EXPENSE_CATEGORIES.filter((c) => byCategory.has(c)).map((c) => ({ category: c, total: round(byCategory.get(c)!) })),
    byUnit: { CAFE: round(byUnit.CAFE), PET_SHOP: round(byUnit.PET_SHOP), COMPARTIDO: round(byUnit.COMPARTIDO) },
  };
}

// Gastos entre dos días ("YYYY-MM-DD", ambos incluidos).
export async function getExpenses(fromKey: string, toKey: string): Promise<{ rows: ExpenseRow[]; totals: ExpenseTotals }> {
  const expenses = await prisma.expense.findMany({
    where: { branchId: DEFAULT_BRANCH_ID, date: { gte: dateKeyToDb(fromKey), lte: dateKeyToDb(toKey) } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    include: { createdBy: { select: { name: true } } },
  });
  const rows = expenses.map((e) => ({
    id: e.id,
    date: dbDateToKey(e.date),
    category: e.category,
    description: e.description,
    amount: e.amount.toNumber(),
    paymentMethod: e.paymentMethod,
    businessUnit: e.businessUnit,
    isFixed: e.isFixed,
    fromCashRegister: e.cashMovementId !== null,
    createdByName: e.createdBy.name,
  }));
  return { rows, totals: totalsOf(rows) };
}
