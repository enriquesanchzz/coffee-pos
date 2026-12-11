// localStorage en memoria para que zustand/persist funcione en Node. Va en
// su propio módulo e importado PRIMERO: los import se evalúan antes que el
// código del archivo, y el store toma el storage al crearse. Node 26 trae
// su propio `localStorage` (vacío sin --localstorage-file) y una asignación
// simple no lo reemplaza: se define la propiedad.
const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  writable: true,
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});
