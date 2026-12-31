import type { WhatsAppMessageKind, WhatsAppMessageStatus } from "@prisma/client";

// Plantillas de WhatsApp (Cloud API de Meta). Meta solo deja que el negocio
// inicie una conversación con una plantilla aprobada: se dan de alta en el
// Administrador de WhatsApp con exactamente este nombre, idioma "Spanish
// (MEX)" y categoría, y el texto con sus variables {{1}}, {{2}}… en el mismo
// orden. El texto se puede ajustar en Meta siempre que cada variable siga
// significando lo mismo. Ver Configuración → WhatsApp, que las muestra para
// copiarlas, y lib/whatsapp.ts, que las manda.
//
// Sin imports de servidor: también lo usa la pantalla de configuración.

export type WhatsAppTemplate = {
  name: string;
  category: "UTILIDAD" | "MARKETING";
  // Para qué sirve, en la pantalla de configuración.
  label: string;
  body: string;
  // Valores de ejemplo que pide Meta al dar de alta la plantilla.
  example: string[];
};

export const WHATSAPP_TEMPLATES: Record<Exclude<WhatsAppMessageKind, "PRUEBA">, WhatsAppTemplate> = {
  PEDIDO_RECIBIDO: {
    name: "pedido_recibido",
    category: "UTILIDAD",
    label: "Pedido en línea recibido",
    body: "Hola {{1}}, recibimos tu pedido {{2}} en {{3}}. Te avisaremos por aquí cuando esté listo. Puedes ver tu pedido en {{4}} cuando quieras.",
    example: ["Ana", "PDP-12345", "Pata de Perro", "https://patadeperro.club/tienda/pedido/abc123"],
  },
  PEDIDO_LISTO: {
    name: "pedido_listo",
    category: "UTILIDAD",
    label: "Pedido listo para recoger",
    body: "Hola {{1}}, tu pedido {{2}} ya está listo para recoger en {{3}}. Total a pagar: {{4}}. Detalles en {{5}} por si los necesitas.",
    example: ["Ana", "PDP-12345", "Calle y número de tu tienda", "$349.00", "https://patadeperro.club/tienda/pedido/abc123"],
  },
  PEDIDO_EN_CAMINO: {
    name: "pedido_en_camino",
    category: "UTILIDAD",
    label: "Pedido en camino (envío)",
    body: "Hola {{1}}, tu pedido {{2}} va en camino. Total a pagar al recibirlo: {{3}}. Detalles en {{4}} por si los necesitas.",
    example: ["Ana", "PDP-12345", "$384.00", "https://patadeperro.club/tienda/pedido/abc123"],
  },
  PEDIDO_CANCELADO: {
    name: "pedido_cancelado",
    category: "UTILIDAD",
    label: "Pedido cancelado",
    body: "Hola {{1}}, cancelamos tu pedido {{2}}. Motivo: {{3}}. Si tienes dudas, responde a este mensaje.",
    example: ["Ana", "PDP-12345", "Se agotó el producto"],
  },
  TARJETA: {
    name: "tarjeta_lealtad",
    category: "UTILIDAD",
    label: "Tarjeta de lealtad (reenvío)",
    body: "Hola {{1}}, esta es tu tarjeta de lealtad de {{2}}: {{3}} Ahí ves tus puntos y tus cupones. Pide en línea con este número y tus puntos se suman solos.",
    example: ["Ana", "Pata de Perro", "https://patadeperro.club/lealtad/c123"],
  },
  BIENVENIDA: {
    name: "tarjeta_bienvenida",
    category: "UTILIDAD",
    label: "Bienvenida con tarjeta y cupón",
    body: "Hola {{1}}, ¡bienvenido a {{2}}! Esta es tu tarjeta de lealtad: {{3}} Tienes un cupón de {{4}}% para tu próxima compra con el código {{5}}. ¡Te esperamos!",
    example: ["Ana", "Pata de Perro", "https://patadeperro.club/lealtad/c123", "10", "BIENVENIDA-AB12CD"],
  },
  RECORDATORIO_PET: {
    name: "recordatorio_resurtido",
    category: "MARKETING",
    label: "Recordatorio de recompra (Pet Shop)",
    body: "Hola {{1}}, ¿cómo está {{2}}? Ya pasaron unas semanas desde que compraste {{3}} en {{4}}. Si quieres que te lo apartemos, responde a este mensaje.",
    example: ["Ana", "Firulais", "Croquetas Adulto 4 kg", "Pata de Perro"],
  },
  RECORDATORIO_CAFE: {
    name: "recordatorio_cafe",
    category: "MARKETING",
    label: "Te extrañamos (Cafetería)",
    body: "Hola {{1}}, hace tiempo que no te vemos por {{2}} y te extrañamos. ¡Te esperamos pronto para tu próximo café!",
    example: ["Ana", "Nomada Café"],
  },
  CUMPLEANOS_CLIENTE: {
    name: "cumpleanos_cliente",
    category: "MARKETING",
    label: "Cumpleaños del cliente",
    body: "¡Feliz cumpleaños, {{1}}! En {{2}} te regalamos un descuento de {{3}} con el código {{4}} ({{5}}). ¡Te esperamos!",
    example: ["Ana", "Nomada Café", "10% en Cafetería", "CUMPLE-AB12CD", "válido hasta el 17 dic 2026"],
  },
  CUMPLEANOS_MASCOTA: {
    name: "cumpleanos_mascota",
    category: "MARKETING",
    label: "Cumpleaños de la mascota",
    body: "¡Hola {{1}}! Es el cumpleaños de {{2}} y en {{3}} le regalamos un descuento de {{4}} con el código {{5}} ({{6}}). ¡Felicidades!",
    example: ["Ana", "Firulais", "Pata de Perro", "15% en Pet Shop", "CUMPLE-AB12CD", "válido hasta el 17 dic 2026"],
  },
  AVISO_EXISTENCIA: {
    name: "aviso_existencia",
    category: "UTILIDAD",
    label: "Avísame cuando llegue",
    body: "Hola {{1}}, ya tenemos {{2}} en {{3}}, como nos pediste que te avisáramos. Puedes pedirlo aquí: {{4}}",
    example: ["Ana", "Croquetas Adulto 4 kg", "Pata de Perro", "https://patadeperro.club/tienda/producto/abc123"],
  },
  CARRITO_PENDIENTE: {
    name: "carrito_pendiente",
    category: "MARKETING",
    label: "Carrito sin terminar",
    body: "Hola {{1}}, dejaste {{2}} en tu carrito de {{3}}. Te lo guardamos: termina tu pedido aquí {{4}}",
    example: ["Ana", "Croquetas Adulto 4 kg y 1 producto más", "Pata de Perro", "https://patadeperro.club/tienda/carrito?recuperar=abc123"],
  },
  ENCUESTA_PEDIDO: {
    name: "encuesta_pedido",
    category: "MARKETING",
    label: "Encuesta después de la entrega",
    body: "Hola {{1}}, ¿cómo te fue con tu pedido {{2}} de {{3}}? Cuéntanos en un minuto y califica tus productos: {{4}}",
    example: ["Ana", "PDP-12345", "Pata de Perro", "https://patadeperro.club/tienda/pedido/abc123#opinion"],
  },
};

// Prueba de conexión: la plantilla que Meta crea sola en toda cuenta nueva
// (en inglés y sin variables).
export const TEST_TEMPLATE = { name: "hello_world", language: "en_US", preview: "Hello World (mensaje de prueba de Meta)" };

// Meta rechaza variables con saltos de línea, tabuladores o más de 4
// espacios seguidos, y vacías.
export function cleanParam(value: string, max = 200): string {
  const text = value.replace(/\s+/g, " ").trim();
  return (text || "-").slice(0, max);
}

export function renderTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (match, n: string) => params[Number(n) - 1] ?? match);
}

// Lo que la pantalla muestra de un aviso automático.
export type WhatsAppMessageView = {
  id: string;
  kind: WhatsAppMessageKind;
  status: WhatsAppMessageStatus;
  error: string | null;
  createdAt: string;
};

export const WHATSAPP_STATUS_LABELS: Record<WhatsAppMessageStatus, string> = {
  PENDIENTE: "enviando…",
  ENVIADO: "enviado",
  ENTREGADO: "entregado",
  LEIDO: "leído",
  FALLIDO: "no se pudo enviar",
};
