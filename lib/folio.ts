// Folio corto de una venta (últimos 8 caracteres del id, en mayúsculas): el
// mismo en el ticket, Ventas y la pantalla "Venta registrada". Sin
// dependencias de servidor para poder usarlo en el POS.
export function saleFolio(id: string) {
  return id.slice(-8).toUpperCase();
}
