import type { Metadata } from "next";
import { tierRewardAmount, tierRewardKind } from "@/lib/loyalty-tier-reward";
import { SettingsHeadingLevel } from "@/components/configuracion/settings-heading";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { activePrograms, PROGRAM_LABELS } from "@/lib/loyalty-points";
import { variantLabel } from "@/lib/coupon-label";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { LoyaltySettingsForm } from "@/components/configuracion/loyalty-settings-form";
import { RedeemSettingsForm } from "@/components/configuracion/redeem-settings-form";
import { LoyaltyBudgetForm } from "@/components/configuracion/loyalty-budget-form";
import { LoyaltyExclusionsCard } from "@/components/configuracion/loyalty-exclusions-card";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { BirthdaySettingsForm } from "@/components/configuracion/birthday-settings-form";
import { LoyaltyTiersEditor } from "@/components/configuracion/loyalty-tiers-editor";

export const metadata: Metadata = { title: "Clientes · Lealtad" };

const SCOPE_LABELS = { CAFE: " en Cafetería", PET_SHOP: " en Pet Shop", GLOBAL: "" } as const;

// Programa de lealtad (antes en Configuración → Lealtad): vive con Clientes
// porque es parte de la relación con ellos. Guardar sigue pidiendo sesión
// de Administración con password (actions/settings.ts requireConfigActor).
export default async function ClientesLealtadPage() {
  const actor = await requireAdminPage("/clientes/lealtad");
  const settings = await getBusinessSettings();
  const programs = activePrograms(settings.loyaltyMode);
  const [tiers, balances, variants, categories, products] = await Promise.all([
    prisma.loyaltyTier.findMany({
      orderBy: { pointsRequired: "asc" },
      include: { rewardVariant: { include: { product: { select: { name: true } } } } },
    }),
    prisma.loyaltyBalance.findMany({ where: { program: { in: programs } }, select: { program: true, points: true } }),
    prisma.productVariant.findMany({
      where: { isActive: true, product: { isActive: true } },
      include: { product: { select: { name: true } } },
      orderBy: [{ product: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.productCategory.findMany({
      select: { id: true, name: true, businessUnit: true, loyaltyEarnPercent: true, parent: { select: { name: true } } },
      orderBy: [{ businessUnit: "asc" }, { name: "asc" }],
    }),
    prisma.product.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, loyaltyEarnPercent: true, category: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  // Clientes en cada nivel hoy: puntos entre el umbral del nivel y el del
  // siguiente de su mismo programa.
  function customerCount(tierId: string) {
    const tier = tiers.find((t) => t.id === tierId)!;
    const next = tiers.find((t) => t.program === tier.program && t.pointsRequired > tier.pointsRequired);
    return balances.filter(
      (b) => b.program === tier.program && b.points >= tier.pointsRequired && (!next || b.points < next.pointsRequired)
    ).length;
  }

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} contentClassName="overflow-hidden">
      <ClientesLayout>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <PageHeader level={2}
          title="Lealtad"
          description="Puntos por compra, niveles con recompensa, cupón de bienvenida y cupones de cumpleaños."
        />
        <SettingsHeadingLevel level="h2">
      <LoyaltySettingsForm initial={settings} />
      <RedeemSettingsForm initial={settings} />
      <LoyaltyExclusionsCard
        categories={categories.map((c) => ({
          id: c.id,
          name: c.parent ? `${c.parent.name} › ${c.name}` : c.name,
          unitLabel: BUSINESS_UNIT_LABELS[c.businessUnit],
          percent: c.loyaltyEarnPercent,
        }))}
        products={products.map((p) => ({ id: p.id, name: p.name, categoryName: p.category.name, percent: p.loyaltyEarnPercent }))}
      />
      <LoyaltyTiersEditor
        programs={programs.map((program) => ({
          program,
          label: program === "GLOBAL" ? "Puntos globales" : PROGRAM_LABELS[program],
          scopeLabel: SCOPE_LABELS[program],
        }))}
        tiers={tiers.map((t) => ({
          id: t.id,
          program: t.program,
          name: t.name,
          pointsRequired: t.pointsRequired,
          benefits: t.benefits,
          rewardType: tierRewardKind(t),
          rewardPercent: t.rewardPercent,
          rewardAmount: tierRewardAmount(t),
          rewardVariantId: t.rewardVariantId,
          rewardVariantLabel: t.rewardVariant ? `${t.rewardVariant.product.name} (${variantLabel(t.rewardVariant)})` : null,
          rewardValidDays: t.rewardValidDays,
          customerCount: customerCount(t.id),
        }))}
        variantOptions={variants.map((v) => ({
          value: v.id,
          label: `${v.product.name} (${variantLabel(v)})`,
          description: `$${v.price.toFixed(2)}`,
        }))}
      />
      <BirthdaySettingsForm initial={settings} />
      <LoyaltyBudgetForm initial={settings} />
        </SettingsHeadingLevel>
      </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
