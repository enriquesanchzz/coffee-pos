import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { zonedDateKey } from "./time";
import type { StoreBannerView } from "./store-banners-shared";

// Banners de la tienda (Administración → Diseño de tienda).

export type StoreBannerAdmin = StoreBannerView & {
  isActive: boolean;
  sortOrder: number;
  // "YYYY-MM-DD" en la zona del negocio; null = sin límite.
  startsOn: string | null;
  endsOn: string | null;
};

export type StoreDesignState = { enabled: boolean; seconds: number; banners: StoreBannerAdmin[] };

export async function getStoreDesignState(): Promise<StoreDesignState> {
  const [branch, banners] = await Promise.all([
    prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { storeBannersEnabled: true, storeBannerSeconds: true } }),
    prisma.storeBanner.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
  ]);
  return {
    enabled: branch?.storeBannersEnabled ?? true,
    seconds: branch?.storeBannerSeconds ?? 5,
    banners: banners.map((b) => ({
      id: b.id,
      imageUrl: b.imageUrl,
      title: b.title,
      linkUrl: b.linkUrl,
      isActive: b.isActive,
      sortOrder: b.sortOrder,
      startsOn: b.startsAt ? zonedDateKey(b.startsAt) : null,
      endsOn: b.endsAt ? zonedDateKey(b.endsAt) : null,
    })),
  };
}

// Lo que ve el cliente: los banners vigentes en su orden, o nada si el
// carrusel está apagado.
export async function getLiveStoreBanners(now = new Date()): Promise<{ banners: StoreBannerView[]; seconds: number }> {
  const branch = await prisma.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { storeBannersEnabled: true, storeBannerSeconds: true },
  });
  const seconds = branch?.storeBannerSeconds ?? 5;
  if (branch && !branch.storeBannersEnabled) return { banners: [], seconds };
  const banners = await prisma.storeBanner.findMany({
    where: {
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, imageUrl: true, title: true, linkUrl: true },
  });
  return { banners, seconds };
}
