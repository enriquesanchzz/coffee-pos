# Categorías en Google, marca, confianza y redes

Mejoras a la tienda en línea que salieron de compararla con otra tienda de mascotas (29/12/2026).

## Una página por categoría

Cada categoría y subcategoría con algo disponible es una página propia para Google: `/tienda?categoria=Juguetes` y `/tienda?categoria=Juguetes&sub=Pelotas`.

- **Título, descripción y encabezado** con el nombre de la categoría y su precio más bajo.
- **Dirección canónica propia** y su lugar en el sitemap. Una búsqueda, talla o marca apunta a su categoría, para no repetir páginas.
- **Mismas direcciones de antes:** los links ya compartidos sirven, y no hay que cambiar el túnel ni la puerta pública.

## Marca

- **Captura:** *Marca (opcional)* en el alta de un producto de Pet Shop y en Productos → el producto → "Fotos y tienda en línea". Sugiere las que ya existen y respeta cómo están escritas ("kong" se guarda como "KONG" si así está en otro producto).
- **En la tienda:** filtro "Marca" (solo si en la vista hay productos con marca), búsqueda, ficha y `?marca=` en el link.
- **Google** recibe la marca y el código de barras del fabricante. Los códigos internos (prefijo 20) no se mandan.

## Confianza en la ficha

Debajo del botón de compra: los días para cambios (Configuración → Sitio web, los mismos de los Términos; la ropa de segunda mano dice que no tiene cambios), el link a los Términos y **"Pregunta por este producto"**, que abre WhatsApp con el nombre y el link ya escritos. Sin WhatsApp ni teléfono configurado, ese link no sale.

## Redes sociales

Configuración → Sitio web → *Redes sociales*: Instagram, Facebook y TikTok. Se escribe el usuario o se pega el link; un link de otro sitio se rechaza. Salen en el pie de la tienda.

## Técnico

- **Base de datos:** migración `20270116100000_marca_y_redes` (`products.brand`; `branches.publicInstagram`, `publicFacebook`, `publicTiktok`). Solo agrega columnas.
- **Reglas puras:** `lib/store-seo.ts`, `lib/product-brand.ts`, `lib/social-links.ts`. Pruebas en `tests/unit/mejoras-tienda.test.ts` y `e2e/mejoras-tienda.spec.ts`.
