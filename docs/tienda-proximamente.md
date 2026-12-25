# Tienda: "En construcción" con cuenta regresiva

Antes de lanzar la tienda en línea, patadeperro.club muestra una portada de **"En construcción"** con la cuenta regresiva a la fecha de apertura. Mientras, la gente puede **registrarse a la tarjeta de lealtad** y ver cómo funcionan los puntos y los niveles, pero **no puede ver productos ni comprar**. Al llegar la fecha, la tienda abre sola.

## Cómo se configura

Configuración → Sitio web → **Tienda en línea**:

1. Marca **Tienda abierta**.
2. En **Abre al público**, pon la fecha y la hora, por ejemplo *4 de enero, 00:00*. La hora es la del negocio, de su zona horaria.
3. Guarda.

Desde ese momento:

- **Antes de la fecha:** la portada es "En construcción". La tarjeta muestra *"Ahora el público ve 'En construcción'"*.
- **Al llegar la fecha:** la tienda abre sola. A quien tenga la página abierta, la cuenta regresiva llega a cero y le aparece el catálogo sin recargar.
- **"Tienda abierta" desmarcada:** al llegar la fecha no abre; la portada vuelve a ser el registro, como siempre.
- **Quitar fecha:** se quita la cuenta regresiva y manda solo "Tienda abierta".

## Qué ve el público antes de abrir

- **Portada (`/` y `/tienda`):**
  - "En construcción", con el día de apertura y una cuenta regresiva en días, horas, minutos y segundos;
  - el botón **"Mientras, crea tu tarjeta de lealtad"**;
  - el formulario de registro, el mismo de `/registro`, con su cupón de bienvenida;
  - **"Cómo funciona tu tarjeta":** puntos, niveles y premios, y regalos, con la configuración real del negocio.
- **Productos, carrito y quiz:** regresan a la portada.
- **Encabezado:** sin carrito ni categorías. *Mi tarjeta* y la cuenta del cliente funcionan normal.
- **Bloqueado:**
  - pedidos: *"La tienda en línea todavía no abre. ¡Muy pronto!"*;
  - avisos de "avísame cuando haya";
  - carritos guardados.
- **Buscadores:** el sitemap solo trae la portada; los productos se agregan al abrir.

## Solo en línea: sin domicilio

En Configuración → Sitio web → **Sitio para clientes**, desmarca **"Mostrar el domicilio en el sitio"**:

- **Pie de la tienda:** deja de mostrar el domicilio, en la portada y en todas las páginas.
- **Siguen mostrándolo:**
  - el aviso de privacidad y los términos, porque la ley pide el domicilio del responsable;
  - "recoger en tienda", si está encendido.
- **Portada de "En construcción":** ya no habla de la tienda física. Solo menciona la entrega que esté encendida: a domicilio, o a domicilio y para recoger.

## Detalles técnicos

- **Base de datos:**
  - `Branch.storeLaunchAt`, migración `20270108100000_tienda_proximamente`;
  - `Branch.publicShowAddress`, migración `20270109100000_domicilio_visible`.
- **Reglas:** `lib/store-launch.ts`:
  - `storeComingSoon` y `storeOpenNow`;
  - la fecha capturada en la zona del negocio;
  - la cuenta regresiva.
- **Ajustes:** `BusinessSettings` lleva `storeLaunchAt`, `storeComingSoon` y `storeOpen`. Las páginas públicas usan `storeOpen`; `onlineStoreEnabled` queda como el interruptor de Configuración.
- **Pantalla:** `components/publico/store-coming-soon.tsx` y `launch-countdown.tsx`.
