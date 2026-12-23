import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { absoluteUrl } from "./public-site";
import { DEFAULT_SETTINGS } from "./settings-shared";
import { syncAppTimeZone } from "./settings";
import { zonedClock } from "./time";
import { queueWhatsApp, willSendWhatsApp } from "./whatsapp";
import { withinCartHours, cartFirstName } from "./saved-carts-shared";
import {
  initialReviewStatus,
  LOW_RATING,
  parseSurveyInput,
  ratingSummary,
  reviewAuthorName,
  SURVEY_DELAY_HOURS,
  SURVEY_SEND_MAX_DAYS,
  SURVEY_WINDOW_DAYS,
  SurveyInputError,
} from "./reviews-shared";

// Encuesta después de la entrega y opiniones de la tienda.
// - El cliente califica su pedido (1 a 5 + comentario) y cada producto desde
//   la página de su pedido (/tienda/pedido/<token>), una vez entregado.
// - Un día después de entregar, si está activado en Configuración →
//   WhatsApp, se le manda el link (plantilla de marketing: solo a quien
//   aceptó recibir WhatsApp).
// - Opiniones de producto: solo estrellas se publican solas; con
//   comentario, Administración las revisa en Clientes → Opiniones.
// - Calificación de 3 o menos: queda "por atender" hasta que alguien le da
//   seguimiento.

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const SURVEY_BATCH = 20;

export { SurveyInputError };

export function surveyUrl(token: string) {
  const path = `/tienda/pedido/${token}#opinion`;
  return absoluteUrl(path) ?? path;
}

function surveyOpen(order: { status: string; closedAt: Date | null }, now: Date) {
  return order.status === "ENTREGADO" && !!order.closedAt && now.getTime() - order.closedAt.getTime() <= SURVEY_WINDOW_DAYS * DAY;
}

async function orderProducts(orderId: string) {
  const items = await prisma.onlineOrderItem.findMany({
    where: { orderId },
    select: { productName: true, productVariant: { select: { productId: true } } },
    orderBy: { productName: "asc" },
  });
  const byId = new Map<string, string>();
  for (const i of items) if (!byId.has(i.productVariant.productId)) byId.set(i.productVariant.productId, i.productName);
  return [...byId].map(([productId, name]) => ({ productId, name }));
}

// Lo que necesita la página del pedido para mostrar la encuesta.
export async function getSurveyForOrder(token: string, now = new Date()) {
  const order = await prisma.onlineOrder.findUnique({
    where: { publicToken: token },
    select: { id: true, kind: true, status: true, closedAt: true, survey: { select: { rating: true } } },
  });
  if (!order || order.kind !== "PEDIDO") return null;
  if (order.survey) return { state: "contestada" as const, rating: order.survey.rating, products: [] };
  if (!surveyOpen(order, now)) return null;
  return { state: "abierta" as const, rating: null, products: await orderProducts(order.id) };
}

export async function submitSurvey(token: string, body: Record<string, unknown>, now = new Date()) {
  const order = await prisma.onlineOrder.findUnique({
    where: { publicToken: token },
    select: { id: true, kind: true, status: true, closedAt: true, name: true, survey: { select: { id: true } } },
  });
  if (!order || order.kind !== "PEDIDO") throw new SurveyInputError("No encontramos ese pedido.");
  if (order.survey) throw new SurveyInputError("Ya recibimos tu opinión de este pedido. ¡Gracias!");
  if (!surveyOpen(order, now)) throw new SurveyInputError("Este pedido ya no recibe opiniones.");
  const input = parseSurveyInput(body, (await orderProducts(order.id)).map((p) => p.productId));
  const authorName = reviewAuthorName(order.name);
  try {
    await prisma.orderSurvey.create({
      data: {
        orderId: order.id,
        rating: input.rating,
        comment: input.comment,
        reviews: {
          create: input.products.map((p) => ({
            orderId: order.id,
            productId: p.productId,
            rating: p.rating,
            comment: p.comment,
            authorName,
            status: initialReviewStatus(p.comment),
          })),
        },
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new SurveyInputError("Ya recibimos tu opinión de este pedido. ¡Gracias!");
    }
    throw err;
  }
}

// Opiniones publicadas de un producto (ficha de la tienda).
export async function getProductReviews(productId: string) {
  const [all, latest] = await Promise.all([
    prisma.productReview.findMany({ where: { productId, status: "PUBLICADA" }, select: { rating: true } }),
    prisma.productReview.findMany({
      where: { productId, status: "PUBLICADA", comment: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, rating: true, comment: true, authorName: true, createdAt: true },
    }),
  ]);
  return {
    ...ratingSummary(all.map((r) => r.rating)),
    latest: latest.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}
export type ProductReviewsView = Awaited<ReturnType<typeof getProductReviews>>;

// --- WhatsApp: la encuesta un día después de entregar -----------------------

const surveyDedupeKey = (orderId: string) => `encuesta:${orderId}`;

async function siteName() {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { publicSiteName: true } });
  return branch?.publicSiteName?.trim() || DEFAULT_SETTINGS.publicSiteName;
}

export async function processOrderSurveys(options: { now?: Date; force?: boolean } = {}): Promise<number> {
  const now = options.now ?? new Date();
  if (!(await willSendWhatsApp("ENCUESTA_PEDIDO"))) return 0;
  await syncAppTimeZone();
  if (!options.force && !withinCartHours(zonedClock(now).hour)) return 0;
  const candidates = await prisma.onlineOrder.findMany({
    where: {
      kind: "PEDIDO",
      status: "ENTREGADO",
      closedAt: { lte: new Date(now.getTime() - SURVEY_DELAY_HOURS * HOUR), gte: new Date(now.getTime() - SURVEY_SEND_MAX_DAYS * DAY) },
      survey: null,
      // Plantilla de marketing: solo a quien aceptó recibir WhatsApp.
      customer: { whatsappOptInAt: { not: null } },
    },
    select: { id: true, folio: true, name: true, phone: true, customerId: true, publicToken: true },
    orderBy: { closedAt: "asc" },
    take: 200,
  });
  if (candidates.length === 0) return 0;
  const tried = new Set(
    (
      await prisma.whatsAppMessage.findMany({
        where: { dedupeKey: { in: candidates.map((c) => surveyDedupeKey(c.id)) } },
        select: { dedupeKey: true },
      })
    ).map((m) => m.dedupeKey)
  );
  const site = await siteName();
  let sent = 0;
  for (const o of candidates.filter((c) => !tried.has(surveyDedupeKey(c.id))).slice(0, SURVEY_BATCH)) {
    const queued = await queueWhatsApp({
      kind: "ENCUESTA_PEDIDO",
      dedupeKey: surveyDedupeKey(o.id),
      phone: o.phone,
      customerId: o.customerId,
      onlineOrderId: o.id,
      params: [cartFirstName(o.name), o.folio, site, surveyUrl(o.publicToken)],
    }).catch((err) => {
      console.error("[whatsapp] encuesta", err);
      return null;
    });
    if (queued && queued.status !== "FALLIDO" && !queued.duplicate) sent += 1;
  }
  return sent;
}

// --- Administración: Clientes → Opiniones -----------------------------------

export async function getOpinionsBoard(now = new Date()) {
  const since = new Date(now.getTime() - 90 * DAY);
  const [surveys, delivered, toFollow, pending, published] = await Promise.all([
    prisma.orderSurvey.findMany({ where: { createdAt: { gte: since } }, select: { rating: true } }),
    prisma.onlineOrder.count({ where: { kind: "PEDIDO", status: "ENTREGADO", closedAt: { gte: since } } }),
    prisma.orderSurvey.findMany({
      where: { rating: { lte: LOW_RATING }, followedUpAt: null },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { order: { select: { id: true, folio: true, name: true, phone: true, publicToken: true } } },
    }),
    prisma.productReview.findMany({
      where: { status: "PENDIENTE" },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { product: { select: { id: true, name: true } }, order: { select: { folio: true } } },
    }),
    prisma.productReview.findMany({
      where: { status: { in: ["PUBLICADA", "OCULTA"] } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { product: { select: { id: true, name: true } }, order: { select: { folio: true } } },
    }),
  ]);
  const reviewView = (r: (typeof pending)[number]) => ({
    id: r.id,
    productId: r.product.id,
    productName: r.product.name,
    folio: r.order.folio,
    rating: r.rating,
    comment: r.comment,
    authorName: r.authorName,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  });
  return {
    summary: { ...ratingSummary(surveys.map((s) => s.rating)), delivered },
    toFollow: toFollow.map((s) => ({
      id: s.id,
      rating: s.rating,
      comment: s.comment,
      createdAt: s.createdAt.toISOString(),
      orderId: s.order.id,
      folio: s.order.folio,
      name: s.order.name,
      phone: s.order.phone,
    })),
    pending: pending.map(reviewView),
    published: published.map(reviewView),
  };
}
export type OpinionsBoard = Awaited<ReturnType<typeof getOpinionsBoard>>;

export async function followUpSurvey(surveyId: string, employeeId: string, note: string | null) {
  const { count } = await prisma.orderSurvey.updateMany({
    where: { id: surveyId, followedUpAt: null },
    data: { followedUpAt: new Date(), followedUpById: employeeId, followUpNote: note?.trim().slice(0, 500) || null },
  });
  if (count === 0) throw new SurveyInputError("Esa encuesta ya se atendió.");
}

export async function moderateReview(reviewId: string, status: "PUBLICADA" | "OCULTA", employeeId: string) {
  const review = await prisma.productReview.update({
    where: { id: reviewId },
    data: { status, moderatedAt: new Date(), moderatedById: employeeId },
    select: { productId: true },
  });
  return review;
}
