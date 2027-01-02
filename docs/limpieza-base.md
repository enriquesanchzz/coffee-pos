# Limpieza de la base

Comando de una sola vez para empezar limpio: se quedan los empleados, Pet Shop y una clienta. No se puede deshacer.

## Cómo correrlo (Windows, con la tienda cerrada)

1. Cierra el turno en **Caja**. Con un turno abierto el comando se detiene.
2. Corre la tarea `PataDePerro-Respaldo` en el Programador de tareas y revisa que el archivo de respaldo sea de hoy.
3. Abre PowerShell y haz el ensayo. Solo enseña cuánto se borraría:

   ```powershell
   cd C:\PataDePerro\app
   node --env-file=C:\PataDePerro\servidor.env node_modules\tsx\dist\cli.mjs scripts\limpiar-base.ts --cliente Aolani
   ```

4. Si los números son correctos, repite el comando con `--aplicar` al final y escribe `BORRAR`.

Si hay más de un cliente con ese nombre, el comando los lista y no hace nada: usa `--cliente` con el teléfono a 10 dígitos.

## Qué se borra y qué se queda

| Se borra | Se queda |
|---|---|
| Ventas, devoluciones, pedidos en línea, apartados y sus opiniones | Empleados, permisos y checklists |
| Turnos, cortes, retiros y conciliaciones | Configuración, zonas de envío, colecciones, banners |
| Los demás clientes, con sus mascotas, puntos, vales, cupones y mensajes | La clienta elegida, con sus mascotas, tarjeta, puntos, vales y cupones |
| Productos, categorías, recetas, insumos, niveles y gastos de Cafetería | Productos, categorías, precios, costos y existencias de Pet Shop |
| Compras, conteos y proveedores que eran solo de Cafetería | Compras y proveedores de Pet Shop; gastos de Pet Shop y de los dos negocios |
| Visitas de la tienda en línea | Bitácora |

- **Existencias:** se quedan como están. Las piezas de las ventas borradas no regresan al inventario.
- **Un producto de Pet Shop guardado en una categoría de Cafetería se borra.** Cámbialo de categoría antes, en Productos.
- Todo va en una transacción: si algo falla, no se cambia nada.

Código: `lib/limpiar-base.ts` y `scripts/limpiar-base.ts`.
