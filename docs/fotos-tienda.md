# Fotos sin fondo en la tienda

La tienda pone cada producto **sobre el color de su categoría**, sin el fondo de la foto y sin cambiarle los colores.

## Cómo funciona

- **Se recorta sola.** La primera vez que la tienda muestra una foto, el servidor le quita el fondo; tarda unos segundos por foto. Mientras, sale la original.
- **La foto original no se toca.** El recorte es otro archivo junto a ella (`…-recorte.webp`).
- **Cuándo se usa el recorte solo:** si el fondo es liso, o si es la foto principal y el recorte quedó claro. Las de ambiente o con medidas salen completas.
- **Para cambiarlo:** Productos → el producto → "Cómo salen en la tienda" → **Sin fondo**. Se guarda al momento.

## Foto de una categoría

En Productos → editar la categoría → **Foto en la tienda**. Solo en las categorías principales de Pet Shop. Sin foto, usa la de uno de sus productos.

## Técnico

- **Recorte:** `workers/photo-cutout.mjs`, en un hilo aparte y una foto a la vez. Corre en la misma computadora: ninguna foto sale a internet.
- **Modelo:** `workers/u2netp.onnx` (U²-Net, licencia Apache 2.0), con `onnxruntime-web` (MIT).
- **Estado:** `lib/photo-cutouts.ts` y la tabla `photo_cutouts` (migración `20270126100000_tienda_compra_guiada`).
- **Dibujo:** `components/publico/product-photo.tsx`.
- **Si falla,** queda la foto original; se vuelve a intentar al reiniciar el servidor.
- **Pruebas:** `tests/unit/recorte-fotos.test.ts`.
