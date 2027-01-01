import type {
  UnitOfMeasure,
  PurchaseOrderStatus,
  TransferStatus,
  PhysicalCountStatus,
} from "@prisma/client";
import type { ChipTone } from "@/lib/order-board";

export const unitLabels: Record<UnitOfMeasure, string> = {
  KG: "kg",
  G: "g",
  L: "L",
  ML: "ml",
  PUMP: "pump",
  PIEZA: "pza",
  CUCHARADA: "cda",
  ESPRESSO_SHOT: "shot",
};

// Cómo se dice en pantalla; el dato guardado no cambia.
export const purchaseOrderStatusLabels: Record<PurchaseOrderStatus, string> = {
  CREADA: "Por recibir",
  PROVEIDA: "Recibida",
  PROVEIDA_PARCIALMENTE: "Recibida en parte",
  CANCELADA: "Cancelada",
};

export const purchaseOrderStatusTones: Record<PurchaseOrderStatus, ChipTone> = {
  CREADA: "honey",
  PROVEIDA: "ok",
  PROVEIDA_PARCIALMENTE: "honey",
  CANCELADA: "plain",
};

export const transferStatusLabels: Record<TransferStatus, string> = {
  ENVIADO: "Enviada",
  EN_TRANSITO: "En tránsito",
  RECIBIDO: "Recibida",
  CANCELADO: "Cancelada",
};

export const physicalCountStatusLabels: Record<PhysicalCountStatus, string> = {
  ABIERTO: "Abierto",
  PENDIENTE_APROBACION: "Pendiente de aprobación",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};
