import type { Metadata } from "next";
import { PublicNotFound } from "@/components/publico/public-not-found";

export const metadata: Metadata = { title: "Página no encontrada", robots: { index: false } };

export default function RegistroNotFound() {
  return <PublicNotFound message="Esta página no existe. Puedes registrarte o ver la tienda." />;
}
