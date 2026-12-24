# Mayoreo

Precios especiales por pieza para quien compra en cantidad, y para clientes mayoristas: veterinarias, criadores, estéticas.

## Cómo se configura

**En el producto** (Productos → producto → presentación → tarjeta **Mayoreo**):

- **Precio de mayoreo:** el precio por pieza. Debe ser menor al precio normal.
- **Desde (piezas):** opcional.
  - Con cantidad: el mayoreo aplica para **cualquier cliente** que lleve esa cantidad o más del producto en la cuenta. Por ejemplo: *$80 desde 5 piezas*.
  - Vacío: el precio es **solo para clientes mayoristas**.
- **Quitar:** deja el producto sin mayoreo.

**En el cliente** (Clientes → ficha → tarjeta **Mayoreo**): la casilla **Cliente mayorista**. Un mayorista paga el precio de mayoreo de todo producto que lo tenga, **lleve las piezas que lleve**. Se distingue con la etiqueta *Mayorista* en la lista de clientes, en su ficha y al elegirlo en caja.

Los cambios de precio y de cliente quedan en la **Bitácora**.

## En caja

No hay que hacer nada a mano: al cobrar, el resumen muestra **"Precio de mayoreo −$X"** con lo que se ahorró el cliente.

- **Por cantidad:** la cantidad mínima se cuenta en una misma línea. Con 4 piezas se cobra el precio normal; al agregar la quinta, el mayoreo se aplica a las cinco.
- **Mayorista:** con el cliente elegido, el mayoreo se aplica desde la primera pieza.
- **No se junta con otras rebajas:** una pieza a precio de mayoreo no entra a 2x1, paquetes, día temático, cupones ni descuentos manuales. Igual que con cualquier otra promoción automática.
- **Cuentas abiertas:** el cliente de la cuenta cuenta para el mayoreo, y al ajustar la cantidad de una línea de mayoreo se conserva su precio por pieza.
- **Ticket y venta:** la pieza conserva su precio normal y el total de la línea baja, como en un 2x1. La línea queda marcada como de mayoreo (`SaleItem.isWholesale`) para reportes futuros.

## Qué no incluye (por ahora)

- **Tienda en línea:** no muestra ni cobra precio de mayoreo. Los pedidos se cobran en caja al precio con el que se hicieron.
- **Escalones:** solo hay un precio de mayoreo por presentación, no varios (por ejemplo, 5 piezas a un precio y 10 a otro).

## Detalles técnicos

- **Base de datos:**
  - `product_variants.wholesalePrice` y `wholesaleMinQty`;
  - `customers.isWholesale`;
  - `sale_items.isWholesale`.
  - Migración `20270107100000_mayoreo`.
- **Regla:** `wholesaleUnitPrice` en `lib/wholesale-shared.ts`.
- **Dónde se aplica:** en `resolveSaleItems` (`actions/pos.ts`), que usan la vista previa del carrito y el cobro. La línea queda con `hasAutomaticPromotion`, y el ahorro se muestra como una promoción más.
- **Acciones:** `setVariantWholesale` (`actions/pet-shop.ts`) y `setCustomerWholesale` (`actions/customer-cleanup.ts`).
