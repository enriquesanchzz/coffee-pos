# Portada de la tienda en línea

La portada (`/tienda`) se arma sola con los productos, las colecciones y la configuración. Lo que no hay, no se muestra.

## Qué sale y de dónde

| Sección | De dónde sale |
| --- | --- |
| Producto estrella | Hasta 3 productos marcados como **Destacado** con piezas. Sin destacados, los primeros del catálogo. Se cambian con los puntos; no avanzan solos |
| Dos datos | Formas de pago y zonas de envío de la configuración. Los cambios solo se explican en los términos. Con zonas de distinto precio dice "Envío desde $X" |
| Banners | Diseño de tienda, dentro de sus fechas. Salen completos, sin recorte |
| ¿Qué necesita hoy? | Colecciones marcadas, si hay al menos dos con piezas |
| Para consentirlo hoy | Los primeros con piezas: 4 en celular y 8 en computadora |
| Solo hay una | Segunda mano con una sola pieza |
| ¿No sabes qué elegir? | Abre el [quiz](quiz-tienda.md) |
| Tarjeta | Con sesión, los puntos del cliente; sin sesión, el texto de la franja de lealtad de Sitio web |
| Ofertas relámpago, colección destacada y toda la tienda | Lo de siempre, abajo |

## Qué hay que capturar

- **Frase de la portada** (Productos → *Fotos y tienda en línea*): hasta 40 caracteres, por ejemplo "Que duerma como rey.". Es el título grande cuando el producto es estrella; vacía, sale su nombre.
- **Mostrar en "¿Qué necesita hoy?"** (Configuración → Colecciones): el nombre de la colección es el texto del cuadro y la foto es la de su primer producto con piezas.

## Navegación

- **Celular:** barra de abajo con Tienda, Buscar, Favoritos, Tarjeta y Carrito. No sale en producto, carrito ni pedir.
- **Computadora:** categorías, búsqueda, favoritos, tarjeta y carrito arriba.
- **Buscar** es `/tienda?buscar=1`. La dirección para Google sigue siendo `/tienda`.

## Código

`components/publico/store-home.tsx` (secciones), `store-catalog.tsx` (búsqueda, listas y catálogo), `store-nav.tsx` (barras), `added-sheet.tsx` (Agregado) y `lib/store-look.ts` (`starProducts`, `treatProducts`, `uniquePieces`, `needTiles`). Pruebas: `e2e/tienda-portada.spec.ts`.
