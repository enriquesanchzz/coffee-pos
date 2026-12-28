// Etiqueta "pata de perro": las barras completas son el cojinete y arriba
// van 4 deditos. Las barras, su texto y sus márgenes no se tocan (se leen
// igual que antes); solo se agranda el lienzo hacia arriba para los dedos.
export function withPawToes(svg: string, barsHeightMm: number, toesMm: number) {
  const viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const bars = [...svg.matchAll(/M([\d.]+) ([\d.]+)L[\d.]+ 0/g)];
  if (!viewBox || bars.length === 0) return svg;
  const [width, height] = [Number(viewBox[1]), Number(viewBox[2])];
  const xs = bars.map((m) => Number(m[1]));
  const minX = Math.min(...xs);
  const barsWidth = Math.max(...xs) - minX;
  // Unidades del SVG por mm: la barra normal mide exactamente barsHeightMm.
  const unitsPerMm = Math.min(...bars.map((m) => Number(m[2]))) / barsHeightMm;
  const area = toesMm * unitsPerMm;
  const ry = area * 0.42;
  const rx = Math.min(ry * 0.82, barsWidth * 0.085);
  const toes = [
    { x: 0.13, y: area * 0.56, angle: -28 },
    { x: 0.38, y: area * 0.43, angle: -9 },
    { x: 0.62, y: area * 0.43, angle: 9 },
    { x: 0.87, y: area * 0.56, angle: 28 },
  ].map(({ x, y, angle }) => {
    const cx = (minX + barsWidth * x).toFixed(1);
    const cy = (y - area).toFixed(1);
    return `<ellipse data-toe cx="${cx}" cy="${cy}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${angle} ${cx} ${cy})" fill="#000000"/>`;
  });
  return svg
    .replace(viewBox[0], `viewBox="0 ${(-area).toFixed(1)} ${width} ${(height + area).toFixed(1)}"`)
    .replace("</svg>", `${toes.join("")}</svg>`);
}
