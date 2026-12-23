# Calidad del catálogo

**Productos → Calidad del catálogo** (`/productos/calidad`) junta en una sola lista todo lo que hay que arreglar en los productos activos.

El botón está arriba en Productos, con el número de pendientes. Cada fila abre el producto en Productos (`/productos?producto=<id>`).

## Qué revisa

Va en orden, de lo más grave a lo menos grave.

| Revisión | Cuándo aparece |
|---|---|
| **Margen negativo** | El precio sin IVA es menor que el costo. |
| **Caducados en existencia** | Productos con caducidad que tienen piezas con fecha vencida. |
| **Agotados pero visibles en la tienda** | Un producto de la tienda en línea sin existencia disponible en ninguna opción. Se descuentan las piezas apartadas por pedidos. |
| **Margen menor a 20%** | Sobre el precio sin IVA. |
| **Por caducar** | Piezas que vencen dentro de los días de alerta del insumo. Si el insumo no tiene días de alerta, son 30. |
| **Sin foto** | Productos visibles en la tienda en línea sin ninguna foto. |
| **Sin descripción** | Productos de la tienda sin descripción. Para no aparecer necesitan al menos 20 letras de descripción o 2 puntos clave. |
| **Sin costo registrado** | Variantes de reventa con inventario sin costo de proveedor en Compras, o recetas cuyos insumos no tienen costo cotizado. |

Al final están las **búsquedas sin resultado** de la tienda en los últimos 30 días. Salen de la analítica de la tienda (`docs/analitica-tienda.md`).

## Cómo se calcula el costo

- **Productos con receta:** se usa el costo actual de la receta activa (`calculateRecipeVersionCost`), igual que en Reportes → Recetas.
- **Reventa con inventario:** se usa el costo del proveedor elegido en Compras (`IngredientSupplier.isSelected`).
- **Reventa sin inventario** (por ejemplo, tarjetas de regalo): no tiene costo en el sistema, así que no se revisa su margen.
- **IVA:** con "Precios con IVA incluido", el margen se calcula sobre el precio sin IVA.

## Técnico

- **Reglas sin base de datos:** `lib/catalog-quality-shared.ts`. Ahí están `MIN_MARGIN_PERCENT`, `DEFAULT_EXPIRY_ALERT_DAYS`, `marginPercent`, `expiryIssues`, `hasPhoto` y `hasDescription`.
- **Datos:** `lib/catalog-quality.ts`, con `getCatalogQuality` y `countCatalogIssues`. El contador de Productos no consulta las búsquedas de la tienda.
- **Pantalla:** `app/productos/calidad/page.tsx`. El enlace directo está en `app/productos/page.tsx` y `components/productos/productos-workspace.tsx` (`initialProductId`).
- **Pruebas:** `tests/unit/calidad-catalogo.test.ts` y `e2e/calidad-catalogo.spec.ts`.
