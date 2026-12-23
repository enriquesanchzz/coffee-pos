import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { WhatsAppSettings, type WhatsAppAdminState } from "@/components/configuracion/whatsapp-settings";
import { prisma } from "@/lib/prisma";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Configuración · WhatsApp" };

export default async function ConfiguracionWhatsAppPage() {
  const { actor, settings } = await loadConfigurationPage();
  const config = await getWhatsAppConfig();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;
  const messages = await prisma.whatsAppMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: 40,
    include: { customer: { select: { name: true } }, onlineOrder: { select: { folio: true } } },
  });

  // Nada secreto llega al navegador: del token y la clave solo si están
  // guardados y los últimos 4 caracteres del token.
  const state: WhatsAppAdminState = {
    whatsappPhone: settings.whatsappPhone,
    businessPhone: settings.phone,
    enabled: config.enabled,
    ready: isWhatsAppReady(config),
    phoneNumberId: config.phoneNumberId ?? "",
    businessAccountId: config.businessAccountId ?? "",
    tokenTail: config.accessToken ? config.accessToken.trim().slice(-4) : null,
    hasAppSecret: !!config.appSecret,
    verifyToken: config.verifyToken,
    webhookUrl: siteUrl ? `${siteUrl}/api/whatsapp/webhook` : null,
    sendOrders: config.sendOrders,
    sendWelcome: config.sendWelcome,
    sendReminders: config.sendReminders,
    sendBirthdays: config.sendBirthdays,
    sendStockAlerts: config.sendStockAlerts,
    sendAbandonedCarts: config.sendAbandonedCarts,
    sendSurveys: config.sendSurveys,
    dailyHour: config.dailyHour,
    messages: messages.map((m) => ({
      id: m.id,
      kind: m.kind,
      status: m.status,
      error: m.error,
      phone: m.phone,
      to: m.customer?.name ?? null,
      folio: m.onlineOrder?.folio ?? null,
      preview: m.preview,
      createdAt: m.createdAt.toISOString(),
    })),
  };

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="WhatsApp"
      description="Avisos automáticos a clientes con la API de WhatsApp de Meta: pedidos en línea, tarjeta de lealtad, recordatorios y cumpleaños."
    >
      <WhatsAppSettings state={state} />
    </ConfigSectionPage>
  );
}
