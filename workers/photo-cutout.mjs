// Quita el fondo de las fotos de producto para la tienda en línea
// (lib/photo-cutouts.ts). Corre en un hilo aparte: tarda ~2 s por foto y no
// debe frenar la caja. Todo es local, sin servicios externos.
//
// El modelo (u2netp.onnx, U²-Net, licencia Apache 2.0) dice dónde está el
// producto; si la orilla de la foto es lisa, el color del fondo afina el
// contorno y recupera lo delgado que el modelo ve a medias (varitas, cuerdas).
import { readFile, rename, writeFile } from "node:fs/promises";
import { parentPort } from "node:worker_threads";
import * as ort from "onnxruntime-web";
import sharp from "sharp";

const MODEL_SIDE = 320;
const MAX_SIDE = 1200;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
// Qué tanto de la orilla debe ser lisa para recortar sin preguntar.
const PLAIN_BORDER = 0.8;

ort.env.wasm.numThreads = 1;
let session = null;
const model = () => (session ??= readFile(new URL("./u2netp.onnx", import.meta.url)).then((file) => ort.InferenceSession.create(file)));

// Dónde está el producto, 0–255, del tamaño de la foto.
async function saliency(rgb, width, height) {
  const input = { raw: { width, height, channels: 3 } };
  const small = await sharp(rgb, input).resize(MODEL_SIDE, MODEL_SIDE, { fit: "fill" }).raw().toBuffer();
  const size = MODEL_SIDE * MODEL_SIDE;
  let max = 1;
  for (const v of small) if (v > max) max = v;
  const tensor = new Float32Array(3 * size);
  for (let i = 0; i < size; i++) {
    for (let c = 0; c < 3; c++) tensor[c * size + i] = (small[i * 3 + c] / max - MEAN[c]) / STD[c];
  }
  const net = await model();
  const result = await net.run({ [net.inputNames[0]]: new ort.Tensor("float32", tensor, [1, 3, MODEL_SIDE, MODEL_SIDE]) });
  const scores = result[net.outputNames[0]].data.subarray(0, size);
  let low = Infinity;
  let high = -Infinity;
  for (const v of scores) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  const mask = Buffer.alloc(size);
  for (let i = 0; i < size; i++) mask[i] = (255 * (scores[i] - low)) / (high - low || 1);
  return sharp(mask, { raw: { width: MODEL_SIDE, height: MODEL_SIDE, channels: 1 } })
    .resize(width, height, { fit: "fill", kernel: "cubic" })
    .extractChannel(0)
    .raw()
    .toBuffer();
}

const TERMS = 6;
const basis = (x, y) => [1, x, y, x * x, x * y, y * y];

function solve(a, b) {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let j = c; j <= n; j++) m[r][j] -= k * m[c][j];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const distance = (r, g, b, bg) => Math.sqrt((r - bg[0]) ** 2 * 0.3 + (g - bg[1]) ** 2 * 0.5 + (b - bg[2]) ** 2 * 0.2);

// Color del fondo en cada punto: una superficie suave ajustada a la orilla
// (blanco, gris de estudio, con degradado). null = la orilla no es lisa.
function plainBackground(rgb, width, height) {
  const samples = [];
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.02));
  const step = Math.max(1, Math.floor((width + height) / 600));
  const push = (px, py) => {
    const i = (py * width + px) * 3;
    samples.push([px / width, py / height, rgb[i], rgb[i + 1], rgb[i + 2]]);
  };
  for (let d = 0; d < band; d++) {
    for (let x = 0; x < width; x += step) (push(x, d), push(x, height - 1 - d));
    for (let y = 0; y < height; y += step) (push(d, y), push(width - 1 - d, y));
  }
  const fit = (list) => {
    const ata = Array.from({ length: TERMS }, () => new Array(TERMS).fill(0));
    const atb = [0, 1, 2].map(() => new Array(TERMS).fill(0));
    for (const s of list) {
      const t = basis(s[0], s[1]);
      for (let i = 0; i < TERMS; i++) {
        for (let j = 0; j < TERMS; j++) ata[i][j] += t[i] * t[j];
        for (let c = 0; c < 3; c++) atb[c][i] += t[i] * s[2 + c];
      }
    }
    for (let i = 0; i < TERMS; i++) ata[i][i] += 1e-3;
    const coef = atb.map((b) => solve(ata, b));
    if (coef.some((c) => c === null)) return null;
    return (x, y) => {
      const t = basis(x, y);
      return coef.map((c) => c.reduce((sum, k, i) => sum + k * t[i], 0));
    };
  };
  const near = (at, limit) => samples.filter((s) => distance(s[2], s[3], s[4], at(s[0], s[1])) < limit);
  let at = fit(samples);
  // Otra vez sin lo que no se parece (el producto que toca la orilla).
  for (const limit of [40, 14, 14]) {
    const list = at && near(at, limit);
    if (!list || list.length < samples.length * 0.5) return null;
    at = fit(list);
  }
  return at && near(at, 14).length / samples.length >= PLAIN_BORDER ? at : null;
}

const ramp = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from)));

// La misma luz más baja, sin cambio de color: una sombra del piso.
function isShadow(r, g, b, bg) {
  const q = [r / Math.max(1, bg[0]), g / Math.max(1, bg[1]), b / Math.max(1, bg[2])];
  const shade = 1 - (q[0] + q[1] + q[2]) / 3;
  // Cerca del producto la sombra toma un poco de su color.
  return shade > 0 && shade < 0.55 && Math.max(...q) - Math.min(...q) < 0.05 + shade * 0.45;
}

// { image, plain, sure }: el producto en WebP con transparencia, recortado a su
// tamaño; null si no quedó un recorte útil. plain = el fondo era liso; sure = el
// modelo distinguió bien el producto.
export async function cutoutImage(input) {
  const { data, info } = await sharp(input)
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const size = width * height;
  if (width < 16 || height < 16) return null;

  // Ya venía sin fondo (PNG con transparencia): solo se ajusta al producto.
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 16) clear++;
  if (clear / size > 0.05) return finish(data, width, height, true, true);

  const rgb = Buffer.alloc(size * 3);
  for (let i = 0; i < size; i++) data.copy(rgb, i * 3, i * 4, i * 4 + 3);
  const mask = await saliency(rgb, width, height);
  const background = plainBackground(rgb, width, height);

  let product = 0;
  let doubt = 0;
  for (let i = 0; i < size; i++) {
    let a = ramp(mask[i], 70, 170);
    if (background) {
      const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
      const bg = background((i % width) / width, Math.floor(i / width) / height);
      const d = distance(r, g, b, bg);
      // En la orilla del recorte, lo que es color de fondo se va.
      if (a < 1) a *= ramp(d, 4, 22);
      // Claramente otro color: es producto aunque el modelo dude.
      if (mask[i] < 200 && !isShadow(r, g, b, bg)) a = Math.max(a, ramp(d, 28, 60));
      if (a > 0 && a < 1) {
        for (let c = 0; c < 3; c++) {
          data[i * 4 + c] = Math.min(255, Math.max(0, (data[i * 4 + c] - (1 - a) * bg[c]) / a));
        }
      }
    }
    data[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) product++;
    if (mask[i] > 60 && mask[i] < 190) doubt++;
  }
  // Casi nada, casi todo, o el modelo no supo qué era el producto.
  if (product / size < 0.01 || product / size > 0.97 || doubt > product * 0.9) return null;
  return finish(data, width, height, background !== null, doubt < product * 0.35);
}

async function finish(pixels, width, height, plain, sure) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < 40) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left) return null;
  const image = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .webp({ quality: 84, alphaQuality: 90 })
    .toBuffer();
  return { image, plain, sure };
}

// Mensajes { id, from, to }: recorta el archivo `from` y lo guarda en `to`.
parentPort?.on("message", async ({ id, from, to }) => {
  try {
    const result = await cutoutImage(await readFile(from));
    if (result) {
      await writeFile(`${to}.tmp`, result.image);
      await rename(`${to}.tmp`, to);
    }
    parentPort.postMessage({ id, ok: true, cut: result !== null, plain: result?.plain ?? false, sure: result?.sure ?? false });
  } catch (err) {
    parentPort.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});
