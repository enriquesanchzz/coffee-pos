import { create } from "zustand";
import type { DomicilioOrigen } from "@prisma/client";
import type { CustomerOption } from "@/lib/customers";

// Cliente y domicilio de la orden en curso. Antes vivían en CartPanel; ahora
// los comparten la barra de la orden (arriba de la cuenta, OrderBar), la
// cuenta y el cobro. A propósito NO se persiste (a diferencia del carrito,
// cart-store.ts): son datos personales y se eligen de nuevo al recargar.
type OrderCustomerState = {
  selectedCustomer: CustomerOption | null;
  // Auditoría de la tienda: con solo el teléfono cualquiera podría usar los
  // cupones o puntos de otro. Ya cuenta como confirmado el elegido con su
  // tarjeta, el que se buscó con su celular completo y el recién creado; los
  // demás se confirman al cobrar con su celular o el QR de su tarjeta
  // (customer-confirm.tsx).
  customerVerified: boolean;
  domicilioAddress: string;
  domicilioOrigen: DomicilioOrigen;
  // Falta cliente o domicilio en "A domicilio": lo marca "Cobrar" antes de
  // abrir el cobro y se muestra junto al campo Cliente (auditoría dic 2026).
  // "Apartar" también lo usa: sin cliente no se aparta.
  domicilioError: string | null;
  setDomicilioError: (error: string | null) => void;
  setSelectedCustomer: (customer: CustomerOption | null, verified?: boolean) => void;
  setCustomerVerified: (verified: boolean) => void;
  setDomicilioAddress: (address: string) => void;
  setDomicilioOrigen: (origen: DomicilioOrigen) => void;
  resetOrderCustomer: () => void;
};

export const useOrderCustomerStore = create<OrderCustomerState>()((set) => ({
  selectedCustomer: null,
  customerVerified: false,
  domicilioAddress: "",
  domicilioOrigen: "TELEFONO",
  domicilioError: null,
  setDomicilioError: (domicilioError) => set({ domicilioError }),
  // El mismo cliente con datos actualizados (mascotas) conserva la marca.
  setSelectedCustomer: (selectedCustomer, verified) =>
    set((state) => ({
      selectedCustomer,
      domicilioError: null,
      customerVerified:
        verified ?? (selectedCustomer !== null && state.selectedCustomer?.id === selectedCustomer.id && state.customerVerified),
    })),
  setCustomerVerified: (customerVerified) => set({ customerVerified }),
  setDomicilioAddress: (domicilioAddress) => set({ domicilioAddress, domicilioError: null }),
  setDomicilioOrigen: (domicilioOrigen) => set({ domicilioOrigen }),
  resetOrderCustomer: () =>
    set({
      selectedCustomer: null,
      customerVerified: false,
      domicilioAddress: "",
      domicilioOrigen: "TELEFONO",
      domicilioError: null,
    }),
}));
