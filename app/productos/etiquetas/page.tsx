import type { Metadata } from "next";
import bwipjs from "bwip-js";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page";
import { formatCurrency } from "@/lib/utils";
import { gs1CheckDigit } from "@/lib/barcode";
import { labelSize } from "@/lib/label-sizes";
import { withPawToes } from "@/lib/paw-label";
import { TicketActions } from "@/components/receipts/ticket-actions";

export const metadata: Metadata = { title: "Etiquetas de código de barras" };

// Formato según el código: EAN-13 / UPC-A / EAN-8 si es numérico y su
// dígito verificador cuadra (lo normal en empaques y en los internos);
// Code 128 para cualquier otro.
function barcodeSvg(code: string, heightMm: number) {
  const numeric = /^\d+$/.test(code);
  const valid = numeric && gs1CheckDigit(code.slice(0, -1)) === Number(code.at(-1));
  const bcid = valid && code.length === 13 ? "ean13" : valid && code.length === 12 ? "upca" : valid && code.length === 8 ? "ean8" : "code128";
  // EAN/UPC con su texto estándar (primer dígito fuera de las barras);
  // Code 128 con el texto centrado.
  return bwipjs.toSVG(
    bcid === "code128"
      ? { bcid, text: code, height: heightMm, includetext: true, textxalign: "center" }
      : { bcid, text: code, height: heightMm, includetext: true }
  );
}

// Etiquetas para impresora térmica de rollo: una por página del tamaño
// elegido (?size=50x25). ?items=variantId:cantidad,…
export default async function EtiquetasPage({
  searchParams,
}: {
  searchParams: Promise<{ items?: string; size?: string }>;
}) {
  await requireAdminPage("/productos");
  const params = await searchParams;
  const size = labelSize(params.size);
  const requested = (params.items ?? "")
    .split(",")
    .map((part) => {
      const [variantId, count] = part.split(":");
      return { variantId, count: Math.max(1, Math.min(500, Number(count) || 1)) };
    })
    .filter((i) => i.variantId);

  const variants = await prisma.productVariant.findMany({
    where: { id: { in: requested.map((r) => r.variantId) }, barcode: { not: null } },
    include: { product: { select: { name: true } } },
  });
  // Los dedos salen de la altura que antes era de barras, para que el
  // código no se encoja a lo ancho (el ancho de cada barra es lo que lee
  // el escáner).
  const toesMm = Math.max(2.5, size.height * 0.19);
  const barsMm = Math.max(5, size.height * 0.42 - toesMm);
  const labels = requested.flatMap(({ variantId, count }) => {
    const variant = variants.find((v) => v.id === variantId);
    if (!variant?.barcode) return [];
    const svg = withPawToes(barcodeSvg(variant.barcode, barsMm), barsMm, toesMm);
    return Array.from({ length: count }, () => ({ variant, svg }));
  });

  return (
    <div className="min-h-screen bg-muted/30 py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${size.width}mm ${size.height}mm; margin: 0; }`}</style>
      <TicketActions backHref="/productos" />
      <p className="mb-4 text-center text-sm text-muted-foreground print:hidden">
        {labels.length} {labels.length === 1 ? "etiqueta" : "etiquetas"} de {size.label}. En el diálogo de impresión elige la
        impresora de etiquetas y tamaño de papel {size.label}, sin márgenes.
      </p>
      {labels.length === 0 && (
        <p className="text-center text-sm text-destructive">No hay variantes con código de barras para imprimir.</p>
      )}
      <div className="flex flex-col items-center gap-3 print:block">
        {labels.map(({ variant, svg }, index) => (
          <div
            key={index}
            data-label
            className="flex flex-col justify-between overflow-hidden bg-white px-[1.5mm] py-[1mm] text-black shadow-sm print:break-after-page print:shadow-none"
            style={{ width: `${size.width}mm`, height: `${size.height}mm` }}
          >
            <div className="flex items-start justify-between gap-1 leading-tight">
              <p className="line-clamp-2 text-[7pt] font-semibold">
                {variant.product.name}
                {variant.name && variant.name !== "Único" ? ` · ${variant.name}` : ""}
              </p>
              <p className="whitespace-nowrap text-[8pt] font-bold">{formatCurrency(variant.price.toNumber())}</p>
            </div>
            <div className="flex min-h-0 flex-1 items-end justify-center [&>svg]:h-full [&>svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
        ))}
      </div>
    </div>
  );
}
