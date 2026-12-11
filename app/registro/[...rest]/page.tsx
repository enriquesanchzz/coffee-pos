import { notFound } from "next/navigation";

// Cualquier ruta que no exista debajo de esta sección usa su not-found.tsx
// (la 404 de clientes) en vez de la general.
export default function UnknownPublicPage() {
  notFound();
}
