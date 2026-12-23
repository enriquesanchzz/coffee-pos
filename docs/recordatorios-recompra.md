# Recordatorios de recompra

Se ven en **Clientes → Recordatorios**. Son mensajes de WhatsApp listos para invitar al cliente a volver.

Hay dos tipos:

- **Cafetería · Te extrañamos:** para quien lleva N días sin comprar café.
- **Pet Shop · Resurtido:** para quien compró croquetas, arena, etc. y ya le toca volver a comprar.

Si WhatsApp está conectado y el recordatorio automático está encendido, se mandan solos a los clientes que aceptaron recibir WhatsApp. A los demás se les manda a mano con un clic.

Un recordatorio que ya se mandó u omitió no vuelve a salir hasta que el cliente compre otra vez.

## Cuándo toca el resurtido

Por cada producto de Pet Shop que compró el cliente, el sistema decide los días así:

1. **El producto tiene 0 días** (por ejemplo, un collar): no se recuerda nunca.
2. **A su ritmo** (encendido de fábrica): si el cliente ya resurtió ese producto **dos veces o más**, se usa su propio ritmo. Es la mediana de los días entre sus compras, con un mínimo de 7 días y un máximo de 180.
   - Si compra croquetas cada 20 días, le llega al día 20, no al 30.
   - Las compras con menos de 3 días entre ellas cuentan como un solo resurtido. Por ejemplo, una bolsa el lunes y otra el miércoles.
   - Un intervalo raro (unas vacaciones) no mueve la mediana.
3. **Si no hay ritmo personal**, se usan los días del producto (al editarlo, en Productos) o, si no tiene, los días generales de Pet Shop.

En la lista se indica cuándo se usó el ritmo personal: "suele comprarlo cada 20 días".

"A su ritmo" se apaga en los Ajustes, al final de la misma pantalla.

## Resultados

La tarjeta **Resultados** muestra, de los recordatorios mandados en los últimos 90 días (a mano o automáticos):

- **Mandados:** clientes avisados. Un aviso de Pet Shop con varios productos cuenta como uno.
- **Regresaron:** cuántos compraron en los **14 días siguientes**, y qué porcentaje son. Para Pet Shop cuenta una compra de Pet Shop; para Te extrañamos, una de Cafetería.
- **Vendido:** el total de esas compras.

Sirve para saber si vale la pena mandarlos y para comparar los mensajes cuando los cambies.

## Mensajes en la ficha del cliente

La ficha de cada cliente (Clientes → el cliente) tiene la sección **Mensajes**. Muestra lo que se le ha mandado:

- WhatsApp automáticos: pedidos, tarjeta, bienvenida, cumpleaños, recordatorios.
- Recordatorios mandados a mano o que se omitieron.

Así quien atiende sabe qué se le dijo antes de escribirle otra vez.

## Código

- `lib/reminder-cadence.ts`: ritmo personal y qué días tocan.
- `lib/reminder-results-shared.ts`: cálculo de resultados.
- Pruebas unitarias de lo anterior: `tests/unit/recompra.test.ts`.
- `lib/reminders.ts` (`getDueReminders`): el ritmo personal se calcula con las fechas de compra de cada cliente y producto.
- `lib/reminder-results.ts`: consultas de resultados e historial.
- Ajuste: `Branch.reminderPersonalCadence`.
