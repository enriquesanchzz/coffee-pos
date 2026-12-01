// bwip-js publica sus tipos solo bajo la condición "node" de `exports`, que
// la resolución "bundler" de TypeScript no usa. En tiempo de ejecución
// Next lo resuelve bien (servidor Node); aquí solo se declara lo que se usa
// (app/productos/etiquetas/page.tsx).
declare module "bwip-js" {
  type RenderOptions = {
    bcid: string;
    text: string;
    height?: number;
    scale?: number;
    includetext?: boolean;
    textxalign?: string;
  };
  const bwipjs: { toSVG(opts: RenderOptions): string };
  export default bwipjs;
}
