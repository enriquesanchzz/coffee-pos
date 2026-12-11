import type { Metadata } from "next";
import { PublicNotFound } from "@/components/publico/public-not-found";

export const metadata: Metadata = { title: "Página no encontrada", robots: { index: false } };

export default function TiendaNotFound() {
  return <PublicNotFound message="Este producto o página ya no está disponible." />;
}
