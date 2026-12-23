// Sucursal única hasta Fase 5 (multi-sucursal). El id coincide con el que
// siembra `prisma/seed.ts` (`Branch` + `StockLocation` iniciales).
export const DEFAULT_BRANCH_ID = "branch-principal";
export const DEFAULT_STOCK_LOCATION_ID = "stock-branch-principal";

// Tope de piezas por línea de venta (carrito del POS y servidor). Evita que
// un dedo pegado al "+" o un error de captura arme una cuenta absurda.
export const MAX_LINE_QUANTITY = 99;

// Producto de sistema "Envío a domicilio" (lib/online-store.ts): una
// variante por zona de Administración → Envíos. No va en Productos ni en
// la cuadrícula de la caja.
export const DELIVERY_CATEGORY_ID = "tienda-envios";
export const DELIVERY_PRODUCT_ID = "tienda-envio-producto";
