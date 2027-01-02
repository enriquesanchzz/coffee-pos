# Venta complementaria

La tienda en línea sugiere productos que van bien con lo que el cliente ve o lleva:

- **En la ficha del producto: "Los dos juntos"**, uno solo.
  - "Agregar los dos" suma los dos precios, sin descuento.
  - Dice "Llévate los dos: envío gratis" solo si esa suma llega al mínimo de envío gratis en todas las zonas. Si no, "Se llevan bien".
- **En el carrito y en "Agregado"**, una sola sugerencia, que se agrega con un toque.
  - Al agregarla ya no se ofrece otra.

Solas, las sugerencias son de productos de una sola presentación: con tallas u opciones hay que elegir en su ficha.

## Cómo elige

1. **Lo que elijas a mano.** En Productos → el producto → "Se llevan bien": hasta 4, en orden. Van primero.
   - En la ficha sale el primero que tenga piezas. Uno con tallas u opciones sale con "Ver opciones".
2. **Lo que se compra junto.** Toma las ventas de los últimos 180 días: las de caja y los pedidos en línea.
   - Si dos productos aparecieron juntos en la misma compra **al menos 2 veces**, se sugieren uno con el otro.
   - Van primero los que más veces se compraron juntos.
3. **Si no hay nada de eso, no sugiere nada.** Antes completaba con lo más vendido de la categoría y salía lo mismo en todos.
4. **Nunca sugiere** lo agotado, lo que ya está en el carrito ni lo que no está en la tienda.

Lo que no elijas a mano mejora solo conforme hay más ventas. Se recalculan cada 15 minutos. Para cambiar ese tiempo, pon la variable `COMPLEMENT_CACHE_SECONDS`, en segundos, en el `.env`.

## Código

- `lib/complements-shared.ts`: el cálculo (`coPurchaseCounts`, `pickComplements`). Sus pruebas unitarias están en `tests/unit/complementos.test.ts`.
- `lib/complements.ts`: lee las compras y guarda el resultado 15 minutos.
- `components/publico/complement-row.tsx`: `PairOffer` (ficha) y `CartSuggestion` (carrito).
- `GET /api/tienda/carrito?ids=…&sugerencias=1`: regresa la sugerencia del carrito.
- Pruebas de navegador: `e2e/complementos.spec.ts`.
