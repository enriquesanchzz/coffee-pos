# Papelera

**Administración → Papelera** (`/administracion/papelera`), solo para Administración.

Lo que se borra en el sistema ya no desaparece al instante: se queda **30 días** en la papelera para poder recuperarlo. Pasado ese plazo se borra solo.

## Qué llega a la papelera

| Qué | Dónde se borra | Al restaurar |
|---|---|---|
| **Producto** (que nunca se vendió) | Productos → Eliminar producto | Vuelve como estaba: activo o archivado, y en la tienda en línea si estaba. Mientras está en la papelera no aparece en caja, en la tienda ni en Productos. |
| **Insumo** | Inventario → editar insumo → Eliminar | Vuelve con sus datos. Si su categoría ya no existe, hay que crearla primero. |
| **Gasto** | Compras → Gastos → Quitar | Vuelve igual: fecha, monto, categoría y, si salió de la caja, su liga con el retiro. |
| **Temporada** | Promociones → Temporadas → Borrar | Vuelve igual. |
| **Colección** | Configuración → Colecciones → Borrar | Vuelve con sus productos (los que sigan existiendo). |
| **Mascota** | Ficha del cliente → Eliminar | Vuelve con su dueño. Si el dueño se fusionó con otro cliente, vuelve con ese. |

Un producto que **ya se vendió** no se borra: se archiva como antes y se reactiva desde Productos.

## Qué se puede hacer en la papelera

- Ver cada cosa con su tipo, quién la borró, cuándo y cuántos días le quedan.
- Filtrar por tipo.
- **Restaurar:** al terminar sale un enlace para ir a verlo.
- **Borrar para siempre** (con confirmación): en un producto, borra también sus variantes, recetas y (en Pet Shop) su artículo de inventario. Si mientras estaba en la papelera algo lo empezó a usar, se queda archivado en vez de borrarse.

Restaurar y borrar para siempre quedan en la **Bitácora** (categoría Papelera).

## Detalles técnicos

- Tabla `trash_items`: tipo, id, nombre, detalle, copia (`data` JSON), quién lo borró y la fecha en que vence. Además se agrega el campo `products.deletedAt`. Migración `20270105100000_papelera`.
- Gastos, temporadas, colecciones, insumos y mascotas se borran de su tabla, y la copia se vuelve a crear con el mismo id al restaurar.
- Un producto no se borra de su tabla mientras está en la papelera: queda con `deletedAt`, inactivo y fuera de la tienda. Antes de mandarlo, se prueba el borrado real en una transacción que se deshace (`canHardDeleteProduct`): si algo lo usa, se archiva.
- Lo vencido se limpia al abrir la papelera (`purgeExpiredTrash`).
- Código: `lib/trash-shared.ts`, `lib/trash.ts`, `lib/product-delete.ts` y `actions/trash.ts`.
