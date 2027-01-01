import type { Metadata } from "next";
import { ensurePetStockItems } from "@/lib/pet-stock";
import { requireAdminPage } from "@/lib/admin-page";
import { InventoryScreen, type InventorySearchParams } from "@/components/inventario/inventory-screen";

export const metadata: Metadata = { title: "Inventario" };

export default async function InventarioPage({ searchParams }: { searchParams: Promise<InventorySearchParams> }) {
  const employee = await requireAdminPage("/inventario");
  await ensurePetStockItems();
  return <InventoryScreen employee={employee} params={await searchParams} />;
}
