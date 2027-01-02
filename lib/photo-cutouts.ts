import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { prisma } from "./prisma";
import { cutoutName, isStoredFileName, MEDIA_PREFIX, uploadDir } from "./uploads";

// Fotos de la tienda sin fondo: el producto queda sobre el color de su
// categoría, sin teñirse. Cada foto se recorta una sola vez, en un hilo aparte
// (workers/photo-cutout.mjs), la primera vez que la tienda la pide; mientras,
// se ve la original. El resultado vive junto a la original, en UPLOAD_DIR, y en
// la tabla photo_cutouts. En Productos se elige original o sin fondo.
// Guía: docs/fotos-tienda.md.

type Job = { url: string; main: boolean };
type WorkerReply = { id: number; ok: boolean; cut?: boolean; plain?: boolean; sure?: boolean; error?: string };

const queue = new Map<string, Job>();
// Las que fallaron no se reintentan hasta reiniciar el servidor.
const failed = new Set<string>();
let running = false;

const fileOf = (url: string) => (url.startsWith(MEDIA_PREFIX) ? url.slice(MEDIA_PREFIX.length) : "");
const canCut = (url: string) => isStoredFileName(fileOf(url)) && !fileOf(url).endsWith("-recorte.webp");

// El recorte vigente de cada foto; las que no aparecen se usan completas.
// `main`: fotos principales. Las demás de la galería (ambiente, medidas) solo
// se recortan solas si su fondo es liso.
export async function photoCutouts(urls: Iterable<string | null>, main: Iterable<string | null> = []): Promise<Map<string, string>> {
  const wanted = [...new Set(urls)].filter((u): u is string => !!u && canCut(u));
  if (wanted.length === 0) return new Map();
  const rows = await prisma.photoCutout.findMany({ where: { url: { in: wanted } } });
  const known = new Set(rows.map((r) => r.url));
  const mains = new Set(main);
  enqueue(wanted.filter((url) => !known.has(url)).map((url) => ({ url, main: mains.has(url) })));
  return new Map(rows.flatMap((r) => (r.enabled && r.cutoutUrl ? [[r.url, r.cutoutUrl] as const] : [])));
}

// Para Productos: cómo va cada foto.
export type PhotoCutoutState = { url: string; cutoutUrl: string | null; enabled: boolean; pending: boolean };
export async function photoCutoutStates(urls: string[]): Promise<PhotoCutoutState[]> {
  const wanted = urls.filter(canCut);
  await photoCutouts(wanted, wanted.slice(0, 1));
  const rows = new Map((await prisma.photoCutout.findMany({ where: { url: { in: wanted } } })).map((r) => [r.url, r]));
  return wanted.map((url) => {
    const row = rows.get(url);
    return { url, cutoutUrl: row?.cutoutUrl ?? null, enabled: row?.enabled ?? false, pending: !row && !failed.has(url) };
  });
}

function enqueue(jobs: Job[]) {
  // Al compilar no se recorta nada.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  for (const job of jobs) if (!failed.has(job.url) && !queue.has(job.url)) queue.set(job.url, job);
  if (!running && queue.size > 0) {
    running = true;
    void drain().finally(() => {
      running = false;
    });
  }
}

// Una por una. El hilo se cierra al terminar para devolver su memoria.
async function drain() {
  let worker: Worker | null = null;
  let id = 0;
  try {
    while (queue.size > 0) {
      const job = queue.values().next().value!;
      const name = fileOf(job.url);
      try {
        const from = path.join(uploadDir(), name);
        let cut = false;
        let enabled = false;
        if (existsSync(from)) {
          worker ??= new Worker(path.join(process.cwd(), "workers", "photo-cutout.mjs"));
          const reply = await ask(worker, { id: ++id, from, to: path.join(uploadDir(), cutoutName(name)) });
          if (!reply.ok) throw new Error(reply.error);
          cut = reply.cut === true;
          enabled = reply.plain === true || (job.main && reply.sure === true);
        }
        const cutoutUrl = cut ? `${MEDIA_PREFIX}${cutoutName(name)}` : null;
        await prisma.photoCutout.upsert({ where: { url: job.url }, create: { url: job.url, cutoutUrl, enabled }, update: { cutoutUrl } });
      } catch (err) {
        failed.add(job.url);
        console.error("foto sin fondo", name, err);
        await worker?.terminate();
        worker = null;
      }
      queue.delete(job.url);
    }
  } finally {
    await worker?.terminate();
  }
}

function ask(worker: Worker, job: { id: number; from: string; to: string }): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(() => reject(new Error("Tardó más de 60 segundos."))), 60_000);
    const onMessage = (reply: WorkerReply) => {
      if (reply.id === job.id) finish(() => resolve(reply));
    };
    const onError = (err: Error) => finish(() => reject(err));
    const onExit = () => finish(() => reject(new Error("El hilo se cerró.")));
    function finish(done: () => void) {
      clearTimeout(timer);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
      done();
    }
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
    worker.postMessage(job);
  });
}
