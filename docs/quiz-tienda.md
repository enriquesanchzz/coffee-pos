# Quiz "¿Qué le compro?"

Una página de la tienda en línea (`/tienda/quiz`) para quien no sabe qué elegir: contesta unas preguntas sobre su mascota y recibe una lista corta de productos que sí le quedan, con el botón de agregar al carrito.

## Dónde está

- **Catálogo:** una tarjeta *"¿No sabes qué elegir?"* a lo ancho, después de los primeros 4 productos, para no empujarlos fuera de la primera pantalla del celular. Se oculta mientras el cliente busca o filtra.
- **Directo:** `/tienda/quiz`, para compartir en redes o WhatsApp. Está en el sitemap.
- **Tienda apagada:** igual que la portada, manda al registro.

## Las preguntas

Se hacen una a la vez; las de una sola respuesta avanzan solas y hay botón **Atrás**. Solo se pregunta lo que la tienda puede usar:

| Pregunta | Cuándo sale | Qué hace |
| --- | --- | --- |
| ¿Para quién es? (perro / gato) | Si hay algo para gato con existencias | Deja fuera lo de la otra mascota |
| ¿De qué tamaño es tu perro? | Si no es gato | Deja fuera lo marcado para otros tamaños |
| ¿Cómo muerde sus juguetes? | Si algún producto tiene nivel de mordida | Un mordelón fuerte solo ve juguetes fuertes; uno moderado, moderados o fuertes |
| ¿Qué estás buscando? | Si hay más de una categoría | Solo esa categoría |
| ¿Hay algo que no pueda comer? | Si algún producto tiene ingredientes capturados | Deja fuera lo que lo contenga |
| ¿Cuánto quieres gastar? | Siempre | Hasta $200, $500, $1,000 o sin límite |

Todas tienen una opción "No sé" o "Lo que sea".

## Cómo elige

**No hay que capturar nada nuevo.** Usa lo que ya tienen los productos en Productos: tamaño de perro, nivel de mordida, ingredientes, categoría y precio. Un producto sin el dato (por ejemplo, un plato sin tamaño) sirve para cualquiera.

- **Para quién:** se sabe por el nombre del producto o de su categoría ("gato", "perro", "cachorro"…). Lo que no dice ninguno sirve para los dos.
- **Fuera:** lo agotado, lo que no le queda (ver tabla) y lo que pasa del presupuesto.
- **Primero:** lo que dice justo lo que se pidió (su tamaño, su mordida, su mascota, la categoría). Después, los destacados, los bien calificados, las ofertas relámpago y lo más vendido.
- **Cuántos:** muestra hasta 6.
- **Categoría sin nada:** si la categoría elegida no tiene nada que le quede, sugiere de otras y lo dice.

Mientras mejor capturados estén el tamaño, la mordida y los ingredientes, mejores son las recomendaciones. La pantalla **Calidad del catálogo** ayuda a encontrar lo que falta.

## Detalles técnicos

- **Reglas:** `lib/store-quiz.ts` (`quizOptions`, `recommendProducts`, `answersSummary`).
- **Pantalla:** `components/publico/store-quiz.tsx`; la página es `app/tienda/quiz/page.tsx`.
- **Datos:** `StoreProduct.allergens` (de `Product.allergenTags`) se agregó para la pregunta de ingredientes.
- **Ruta pública:** `/tienda/quiz` se agregó a `PUBLIC_PATHS` en `server.js`.
- **Sin base de datos:** todo pasa en el navegador. No se guardan respuestas.
