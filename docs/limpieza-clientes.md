# Limpieza de clientes

**Clientes → Limpieza** (`/clientes/limpieza`), solo para Administración. Tiene tres partes.

## Posibles duplicados

El sistema busca parejas de clientes que parecen la misma persona y las muestra de la más segura a la menos segura:

| Razón | Cómo se detecta |
|---|---|
| Mismo teléfono | Últimos 10 dígitos iguales (`+52 1 341…` = `341…`). |
| Mismo email | Sin importar mayúsculas. |
| Mismo nombre y cumpleaños | Nombre sin acentos ni mayúsculas, más la misma fecha. |
| Mismo nombre | Nombre completo (dos palabras o más) igual. "Ana" sola no cuenta. |

Cada pareja muestra compras, puntos, mascotas, cumpleaños y fecha de alta de cada uno. Por omisión se sugiere conservar el de más compras (o el más antiguo).

### Fusionar

**Fusionar** junta los dos en el que elegiste conservar:

- **Pasan al que se queda:** las ventas, los pedidos en línea, los vales, las mascotas (con sus cumpleaños), los recordatorios, los avisos de existencia, los carritos, los mensajes del buzón, los mensajes de WhatsApp, los favoritos y los cupones personales (bienvenida, recompensas, cumpleaños).
- **Puntos:** se suman por programa, con su historial. El descuento permanente de nivel se recalcula con el total.
- **Sellos:** se suman. Si el que se queda no tenía tarjeta, se queda con la del otro. Si los dos tenían, la tarjeta física del repetido sigue funcionando y muestra los datos del que se quedó.
- **Datos de contacto:** se completan los que le falten al que se queda (teléfono, email, domicilio, cumpleaños, permiso de WhatsApp, cuenta de la tienda). Las etiquetas se juntan.
- **El repetido:** se queda sin teléfono ni email y sale de listas, búsquedas, cumpleaños y envíos. Su ficha redirige al que se quedó, y su sesión en la tienda se cierra.
- **Bitácora:** queda registro con qué se movió, más el teléfono y el email del repetido (acción "Fusionó clientes duplicados").

No se puede deshacer, por eso se pide confirmación.

**No son la misma persona** guarda la pareja para que no vuelva a aparecer.

## Importar clientes

Un archivo **CSV** (en Excel, Google Sheets o Numbers: "Guardar como" CSV), o el contenido pegado. La primera fila son los encabezados:

| Columna | Nombres que se reconocen |
|---|---|
| **Nombre** (obligatoria) | Nombre, Nombre completo, Cliente |
| Teléfono | Teléfono, Tel, Celular, WhatsApp, Móvil |
| Email | Email, Correo, Correo electrónico |
| Cumpleaños | Cumpleaños, Fecha de nacimiento (DD/MM/AAAA, AAAA-MM-DD) |
| Etiquetas | Etiquetas (separadas por coma) |
| Domicilio | Domicilio, Dirección |

El separador puede ser coma, punto y coma o tabulador. Además se pueden poner **etiquetas para todos** (p. ej. "expo navidad").

1. **Revisar antes de importar** muestra cada renglón como Nuevo, Ya existe (por teléfono o email) o Error (teléfono que no tiene 10 dígitos, fecha inválida, repetido dentro del archivo, teléfono de un cliente y email de otro…). En este paso todavía no se guarda nada.
2. **Importar** crea los nuevos con su tarjeta de lealtad, sin cupón de bienvenida ni WhatsApp y con origen "IMPORTADO". A los que ya existían solo se les agregan las etiquetas y los datos que les falten. Los renglones con error se saltan.

Límite: 2,000 clientes por archivo. Queda en la Bitácora ("Importó clientes").

## Etiquetas

- En la **ficha del cliente**, en la tarjeta Etiquetas, se agregan y se quitan. Se sugieren las que ya se usan.
- En la **lista de Clientes** hay un filtro por etiqueta, y cada cliente muestra las suyas.
- En **Limpieza** se ven todas las etiquetas con cuántos clientes tiene cada una.
- Se guardan en minúsculas, con un máximo de 10 por cliente y 30 letras cada una.

## Detalles técnicos

- Migración `20270104100000_limpieza_clientes`: crea `customers.tags`, `customers.mergedIntoId` y `mergedAt`, el origen `IMPORTADO` y la tabla `customer_duplicate_dismissals`.
- Reglas puras: `lib/customer-cleanup-shared.ts`. Fusión: `lib/customer-merge.ts`. Pantalla: `lib/customer-cleanup.ts`. Acciones: `actions/customer-cleanup.ts`.
- Lo que no se junta: el descuento permanente de nivel del repetido (se desactiva y se recalcula el del que se queda), y los premios de nivel o de cumpleaños que el que se queda ya tenía en el mismo ciclo o año (se quedan en el repetido para no darlos dos veces).
