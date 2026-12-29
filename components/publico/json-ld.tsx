// Datos estructurados para Google. "<" escapado: un texto capturado (nombre,
// descripción) no puede cerrar la etiqueta.
export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
