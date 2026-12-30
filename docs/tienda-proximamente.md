# Portada antes de abrir: registro a la tarjeta

Antes de lanzar la tienda en línea, patadeperro.club muestra la **página de registro** con la fecha de apertura. La gente **obtiene su tarjeta** y ve los premios, pero **no puede ver productos ni comprar**. Al llegar la fecha, la tienda abre sola. Es la misma página de `/registro`; con la tienda ya abierta sale sin fecha ni cuenta regresiva.

## Cómo se configura

Configuración → Sitio web → **Tienda en línea**:

1. Marca **Tienda abierta**.
2. En **Abre al público**, pon la fecha y la hora, por ejemplo *4 de enero, 00:00*. La hora es la del negocio, de su zona horaria.
3. Guarda.

Desde ese momento:

- **Antes de la fecha:** la portada es la página de registro. En Configuración la tarjeta muestra *"Ahora el público ve 'En construcción'"*.
- **Al llegar la fecha:** la tienda abre sola. A quien tenga la página abierta le aparece el catálogo sin recargar; si está escribiendo sus datos o los de su mascota, al terminar ese paso.
- **"Tienda abierta" desmarcada:** al llegar la fecha no abre; la portada vuelve a ser el registro, como siempre.
- **Quitar fecha:** se quitan la fecha y la cuenta regresiva, y manda solo "Tienda abierta".

## Qué ve el público antes de abrir

- **Portada (`/` y `/tienda`)**, por pasos:
  1. **Inicio:** nombre, regalo de bienvenida y fecha de apertura.
  2. **Datos:** WhatsApp, contraseña, aviso de privacidad (obligatorio) y promociones (opcional). Al terminar, la cuenta ya existe.
  3. **Mascota:** perro o gato, nombre y cumpleaños; se puede saltar.
  4. **Final:** cuenta regresiva en días, horas y minutos, "Agregar otra mascota" (máximo 5) y "Ver mi tarjeta".
- **Quien regresa con su sesión** ve "Hola de nuevo", sus mascotas y su saldo real.
- **Premios:** la regla de puntos, los niveles y los porcentajes salen de Configuración. El título anuncia el porcentaje más alto de los niveles visibles.
- **Productos, carrito y quiz:** regresan a la portada.
- **Encabezado:** solo el nombre y *Ya tengo tarjeta*, que lleva a entrar a la cuenta.
- **Bloqueado:**
  - pedidos: *"La tienda en línea todavía no abre. ¡Muy pronto!"*;
  - avisos de "avísame cuando haya";
  - carritos guardados.
- **Buscadores:** el sitemap solo trae la portada; los productos se agregan al abrir.

## Solo en línea: sin domicilio

En Configuración → Sitio web → **Sitio para clientes**, desmarca **"Mostrar el domicilio en el sitio"**:

- **Pie de la tienda:** deja de mostrar el domicilio y el horario, en la portada y en todas las páginas.
- **Siguen mostrándolo:**
  - el aviso de privacidad y los términos, porque la ley pide el domicilio del responsable;
  - "recoger en tienda", si está encendido.
- **Portada:** no habla de la tienda física.

## Detalles técnicos

- **Base de datos:**
  - `Branch.storeLaunchAt`, migración `20270108100000_tienda_proximamente`;
  - `Branch.publicShowAddress`, migración `20270109100000_domicilio_visible`.
- **Reglas:** `lib/store-launch.ts`:
  - `storeComingSoon` y `storeOpenNow`;
  - la fecha capturada en la zona del negocio;
  - la cuenta regresiva.
- **Ajustes:** `BusinessSettings` lleva `storeLaunchAt`, `storeComingSoon` y `storeOpen`. Las páginas públicas usan `storeOpen`; `onlineStoreEnabled` queda como el interruptor de Configuración.
- **Pantalla:** `components/publico/store-coming-soon.tsx` (datos y premios), `signup-form.tsx` (pasos) y `launch-countdown.tsx`. `StoreShell compact` pone el encabezado y el pie.
- **Mascota después del alta:** `POST /api/cuenta/mascotas`; el dueño sale de la sesión. Está en `PUBLIC_POST_PATHS` y necesita estar en el `path` del túnel.
