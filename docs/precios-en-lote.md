# Cambio de precios en lote

Para subir o bajar muchos precios a la vez, por ejemplo cuando un proveedor sube su lista o para ajustar una categoría completa. Se abre en **Productos → Cambiar precios** (`/productos/precios`). Lo usa Administración y requiere el permiso RECETA_MODIFICAR.

## Cómo se usa

1. **Elige los productos.** Filtra por negocio (Café o Pet Shop), categoría o nombre.
   - Por omisión entran todos los productos filtrados.
   - Puedes quitar cualquiera con su casilla o usar "Elegir todos".
   - Cada variante (talla, tamaño) es una fila.
2. **Cómo cambia el precio:**
   - **Porcentaje:** `10` sube 10% y `-15` baja 15%. Acepta de −90% a +300%.
   - **Monto:** `20` suma $20 y `-10` resta $10.
   - **Precio fijo:** todos los elegidos quedan en ese precio.
   - **Redondeo:**
     - sin redondeo (mínimo $0.50);
     - al peso;
     - a múltiplos de $5;
     - **terminación en 9** (el más cercano: $152 → $149, $156 → $159).
3. **Revisa y aplica.**
   - La tabla muestra el precio actual y el nuevo. También muestra el **margen nuevo** sobre el precio sin IVA, igual que en Calidad del catálogo, cuando se conoce el costo: de la receta, o del proveedor elegido en Compras.
   - Las filas con margen menor a 20% se marcan y un aviso dice cuántas son, y si alguna queda por debajo del costo.
   - Se pide confirmar antes de guardar.

## Qué pasa al aplicar

- El precio cambia al momento en caja y en la tienda en línea.
- Los pedidos en línea abiertos conservan el precio con el que se pidieron, como ya pasaba.
- Las ofertas relámpago se calculan sobre el precio nuevo.
- El servidor **recalcula** cada precio desde el que tiene en ese momento y no usa los números de la vista previa. Las variantes cuyo precio no cambia con la regla se omiten.
- Se guarda el antes y el después de cada variante en un lote (`PriceChangeBatch` y `PriceChangeItem`).
- La Bitácora registra "Cambió precios" con la regla, el número de precios y el detalle de cada uno.

## Deshacer

En **Cambios recientes** aparecen los últimos 15 lotes, con quién los hizo y unos ejemplos. **Deshacer** regresa cada variante a su precio anterior.

- Si un precio se cambió después del lote (a mano o con otro lote), **no se pisa**. El aviso dice cuántos se dejaron.
- Un lote solo se puede deshacer una vez. Queda marcado como "Deshecho", con quién y cuándo, y también se anota en la Bitácora.

## Técnico

- **Lógica pura:** `lib/bulk-prices-shared.ts` (reglas, redondeo, validación y descripción). Sus pruebas están en `tests/unit/precios-en-lote.test.ts`.
- **Lectura:** `lib/bulk-prices.ts`, con las filas y su costo y el historial.
- **Acciones:** `applyBulkPriceChange` y `revertPriceBatch`, en `actions/bulk-prices.ts`. Pueden cambiar hasta 1000 variantes por lote.
- **Excluidos:** las variantes de envío por zona y los productos o variantes inactivos.
- **Migración:** `20261228100000_precios_en_lote`.
- **e2e:** `e2e/precios-en-lote.spec.ts`.
