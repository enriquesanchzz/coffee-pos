import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { BusinessUnit, SaleOrderType, UnitOfMeasure } from "@prisma/client";
import type { CreateSaleItemInput } from "@/actions/pos";
import { randomId } from "@/lib/id";
import { MAX_LINE_QUANTITY } from "@/lib/constants";

export type OnlineOrderInCart = { id: string; folio: string; prepaid?: { voucherCode: string; paid: number; online: boolean } | null };

export type CartModifier = {
  modifierOptionId: string;
  name: string;
  priceDelta: number;
};

export type CartExtraIngredient = {
  ingredientId: string;
  name: string;
  quantity: number;
  unit: string;
  /** Vista previa — actions/pos.ts recalcula el precio real al confirmar. */
  priceDelta: number;
};

export type CartLine = {
  /** Identificador local de la línea (no es id de base de datos). */
  lineId: string;
  productVariantId: string;
  productName: string;
  variantName: string;
  imageUrl: string | null;
  unitBasePrice: number;
  modifiers: CartModifier[];
  extraIngredients: CartExtraIngredient[];
  notes: string;
  quantity: number;
  // Cafetería / Pet Shop (etiqueta de la línea). Opcional: un carrito
  // guardado antes de este cambio no lo trae.
  businessUnit?: BusinessUnit;
  // Piezas disponibles (Pet Shop): el "+" se detiene ahí. null/undefined =
  // sin tope propio (solo MAX_LINE_QUANTITY).
  maxQuantity?: number | null;
};

// Tope de una línea: el de piezas disponibles si lo tiene.
export function lineCap(line: { maxQuantity?: number | null }) {
  return line.maxQuantity != null ? Math.min(MAX_LINE_QUANTITY, Math.max(0, line.maxQuantity)) : MAX_LINE_QUANTITY;
}

export type AddLineInput = {
  productVariantId: string;
  productName: string;
  variantName: string;
  imageUrl: string | null;
  unitBasePrice: number;
  modifiers: CartModifier[];
  extraIngredients: CartExtraIngredient[];
  notes: string;
  /** Cantidad inicial de la línea — default 1 (ej. diálogo de personalizar). */
  quantity?: number;
  businessUnit?: BusinessUnit;
  maxQuantity?: number | null;
};

function modifierSignature(modifiers: CartModifier[]) {
  return modifiers
    .map((m) => m.modifierOptionId)
    .sort()
    .join(",");
}

function extraIngredientSignature(extras: CartExtraIngredient[]) {
  return extras
    .map((e) => `${e.ingredientId}:${e.quantity}`)
    .sort()
    .join(",");
}

// Firma completa de una línea "idéntica" — una bebida con nota o extra
// libre nunca se agrupa silenciosamente con una genérica que se ve igual
// mas no lo es.
export function lineSignature(line: {
  productVariantId: string;
  modifiers: CartModifier[];
  extraIngredients: CartExtraIngredient[];
  notes: string;
}) {
  return [
    line.productVariantId,
    modifierSignature(line.modifiers),
    extraIngredientSignature(line.extraIngredients),
    line.notes.trim(),
  ].join("|");
}

function lineUnitPrice(
  line: Pick<CartLine, "unitBasePrice" | "modifiers" | "extraIngredients">
) {
  return (
    line.unitBasePrice +
    line.modifiers.reduce((sum, m) => sum + m.priceDelta, 0) +
    line.extraIngredients.reduce((sum, e) => sum + e.priceDelta, 0)
  );
}

type CartState = {
  lines: CartLine[];
  orderType: SaleOrderType;
  setOrderType: (orderType: SaleOrderType) => void;
  // Solo aplica cuando orderType = CONSUMO_LOCAL ("Mesa").
  tableNumber: string;
  setTableNumber: (tableNumber: string) => void;
  // Cuenta abierta que se está retomando (ver open-tabs-dialog.tsx) — los
  // productos del carrito son la SIGUIENTE ronda a agregarle, no una
  // venta nueva. null = venta normal de un solo paso, sin cambios.
  activeTabId: string | null;
  setActiveTabId: (activeTabId: string | null) => void;
  // Pedido de la tienda en línea que se está cobrando (Pedidos en línea →
  // "Cobrar y entregar"): createSale lo marca entregado. Se suelta al limpiar.
  // prepaid: el vale con lo ya pagado (apartado o pago en línea).
  onlineOrder: OnlineOrderInCart | null;
  setOnlineOrder: (onlineOrder: OnlineOrderInCart | null) => void;
  addLine: (input: AddLineInput) => void;
  // "Cambiar": reemplaza lo elegido en una línea sin moverla de lugar.
  updateLine: (lineId: string, input: AddLineInput) => void;
  incrementLine: (lineId: string) => void;
  decrementLine: (lineId: string) => void;
  removeLine: (lineId: string) => void;
  // "Deshacer" tras quitar una línea por error (ver cart-panel.tsx) — no
  // pasa por addLine porque eso agrupa por receta/nota idéntica; esto
  // repone la línea removida tal cual, sin intentar fusionarla con otra.
  restoreLine: (line: CartLine) => void;
  clear: () => void;
  subtotal: () => number;
  // Dueño del carrito guardado ("empleado:turno") — si cambia el empleado o
  // el turno, lo guardado de otra persona/turno se descarta (ver claimCart).
  ownerKey: string | null;
  claimCart: (ownerKey: string) => void;
};

export const CART_STORAGE_KEY = "nomada-pos-cart";

// El carrito se guarda en localStorage (no sessionStorage) para que una
// recarga accidental, un cuelgue del navegador, cerrar la app por
// completo o un reinicio de la tablet no hagan perder la orden en curso
// (QA-004) — sessionStorage se perdía justo en ese último caso.
// ownerKey ("empleado:turno") sigue protegiendo contra un carrito viejo
// de otro empleado/turno filtrándose (ver claimCart): localStorage no
// tiene vencimiento propio, así que esa es la única barrera. skipHydration:
// se rehidrata en PosWorkspace al montar, para que el HTML del servidor
// (carrito vacío) coincida al hidratar.
export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
  lines: [],
  orderType: "PARA_LLEVAR",
  setOrderType: (orderType) => set({ orderType }),
  tableNumber: "",
  setTableNumber: (tableNumber) => set({ tableNumber }),
  activeTabId: null,
  setActiveTabId: (activeTabId) => set({ activeTabId }),
  onlineOrder: null,
  setOnlineOrder: (onlineOrder) => set({ onlineOrder }),

  // Agrupa por variante + mismo set de modificadores/extras/nota (misma
  // "receta" exacta), sumando cantidad en vez de crear una línea duplicada.
  addLine: (input) =>
    set((state) => {
      const signature = lineSignature(input);
      const existing = state.lines.find((line) => lineSignature(line) === signature);
      const quantity = input.quantity ?? 1;

      if (existing) {
        // Existencias recién leídas del catálogo mandan sobre las guardadas.
        const merged = { ...existing, maxQuantity: input.maxQuantity ?? existing.maxQuantity };
        return {
          lines: state.lines.map((line) =>
            line.lineId === existing.lineId
              ? { ...merged, quantity: Math.min(lineCap(merged), line.quantity + quantity) }
              : line
          ),
        };
      }
      if (lineCap(input) <= 0) return state;

      const newLine: CartLine = {
        lineId: randomId(),
        productVariantId: input.productVariantId,
        productName: input.productName,
        variantName: input.variantName,
        imageUrl: input.imageUrl,
        unitBasePrice: input.unitBasePrice,
        modifiers: input.modifiers,
        extraIngredients: input.extraIngredients,
        notes: input.notes,
        quantity: Math.min(lineCap(input), quantity),
        businessUnit: input.businessUnit,
        maxQuantity: input.maxQuantity ?? null,
      };

      return { lines: [...state.lines, newLine] };
    }),

  // Si al cambiarla queda idéntica a otra línea se juntan en la editada,
  // como al agregar; si juntas rebasan el tope, se dejan separadas para no
  // perder piezas.
  updateLine: (lineId, input) =>
    set((state) => {
      const current = state.lines.find((line) => line.lineId === lineId);
      if (!current || lineCap(input) <= 0) return state;
      const next: CartLine = {
        ...current,
        ...input,
        lineId,
        maxQuantity: input.maxQuantity ?? null,
        quantity: Math.min(lineCap(input), Math.max(1, input.quantity ?? current.quantity)),
      };
      const signature = lineSignature(next);
      const twin = state.lines.find((line) => line.lineId !== lineId && lineSignature(line) === signature);
      const joined = twin && next.quantity + twin.quantity <= lineCap(next) ? twin : undefined;
      if (joined) next.quantity += joined.quantity;
      return {
        lines: state.lines
          .filter((line) => line.lineId !== joined?.lineId)
          .map((line) => (line.lineId === lineId ? next : line)),
      };
    }),

  incrementLine: (lineId) =>
    set((state) => ({
      lines: state.lines.map((line) =>
        line.lineId === lineId
          ? { ...line, quantity: Math.min(lineCap(line), line.quantity + 1) }
          : line
      ),
    })),

  decrementLine: (lineId) =>
    set((state) => ({
      lines: state.lines
        .map((line) =>
          line.lineId === lineId
            ? { ...line, quantity: line.quantity - 1 }
            : line
        )
        .filter((line) => line.quantity > 0),
    })),

  removeLine: (lineId) =>
    set((state) => ({
      lines: state.lines.filter((line) => line.lineId !== lineId),
    })),

  restoreLine: (line) =>
    set((state) =>
      state.lines.some((l) => l.lineId === line.lineId) ? state : { lines: [...state.lines, line] }
    ),

  clear: () => set({ lines: [], onlineOrder: null }),

  // En centavos enteros: sumar en punto flotante daba cosas como
  // 52.88 * 3 = 158.64000000000001.
  subtotal: () =>
    get().lines.reduce((cents, line) => cents + Math.round(lineUnitPrice(line) * line.quantity * 100), 0) / 100,

  ownerKey: null,
  claimCart: (ownerKey) => {
    if (get().ownerKey === ownerKey) return;
    set({ ownerKey, lines: [], orderType: "PARA_LLEVAR", tableNumber: "", activeTabId: null, onlineOrder: null });
  },
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state) => ({
        lines: state.lines,
        orderType: state.orderType,
        tableNumber: state.tableNumber,
        activeTabId: state.activeTabId,
        onlineOrder: state.onlineOrder,
        ownerKey: state.ownerKey,
      }),
    }
  )
);

export { lineUnitPrice };

// Mismo mapeo CartLine -> CreateSaleItemInput que checkout-dialog.tsx
// usa al cobrar — reusado también por "Dejar cuenta abierta"
// (openTab/addItemsToTab) para no duplicarlo.
export function cartLineToSaleItemInput(line: CartLine): CreateSaleItemInput {
  return {
    productVariantId: line.productVariantId,
    quantity: line.quantity,
    modifierOptionIds: line.modifiers.map((m) => m.modifierOptionId),
    extraIngredients: line.extraIngredients.map((e) => ({
      ingredientId: e.ingredientId,
      quantity: e.quantity,
      unit: e.unit as UnitOfMeasure,
    })),
    notes: line.notes || undefined,
  };
}

// Piezas de la cuenta guardada en este navegador, desde cualquier pantalla
// (fuera del POS el store no se ha rehidratado).
export function savedCartPieces(): number {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "null");
    const lines: { quantity?: unknown }[] = Array.isArray(saved?.state?.lines) ? saved.state.lines : [];
    return lines.reduce((n, line) => n + (Number(line.quantity) || 0), 0);
  } catch {
    return 0;
  }
}
