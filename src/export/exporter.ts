import { Application, Container } from 'pixi.js';
import { evalProp } from '../model/anim';
import type { Scene } from '../model/types';
import { SceneRenderer } from '../render/SceneRenderer';

export type ExportFormat = 'png' | 'jpeg' | 'pngseq' | 'webm' | 'mp4' | 'prores' | 'gif' | 'mov' | 'qtrle' | 'avi';
export type ExportRange = 'all' | 'in' | 'out';

export interface FormatDef {
  id: ExportFormat;
  label: string;
  detail: string;
  group: 'Images' | 'Vidéos transparentes' | 'Vidéos sur fond';
  /** Le format garde la transparence ? Sinon un fond est appliqué. */
  alpha: boolean;
  /** Une seule image (à la tête de lecture) ou une animation. */
  still: boolean;
  /** Passe par FFmpeg. */
  ffmpeg: boolean;
  audio: boolean;
}

export const FORMATS: FormatDef[] = [
  { id: 'png', label: 'PNG', detail: 'Image transparente à la tête de lecture', group: 'Images', alpha: true, still: true, ffmpeg: false, audio: false },
  { id: 'jpeg', label: 'JPEG', detail: 'Image sur fond uni, légère', group: 'Images', alpha: false, still: true, ffmpeg: false, audio: false },
  { id: 'pngseq', label: 'Séquence PNG', detail: 'Une image transparente par image du synthé', group: 'Images', alpha: true, still: false, ffmpeg: false, audio: false },
  { id: 'mp4', label: 'MP4', detail: 'H.264, lisible partout', group: 'Vidéos sur fond', alpha: false, still: false, ffmpeg: true, audio: true },
  { id: 'mov', label: 'MOV · H.264', detail: 'QuickTime H.264, pour Mac et le montage', group: 'Vidéos sur fond', alpha: false, still: false, ffmpeg: true, audio: true },
  { id: 'webm', label: 'WebM', detail: 'VP9 alpha, léger : idéal pour OBS, vMix et le web', group: 'Vidéos transparentes', alpha: true, still: false, ffmpeg: true, audio: true },
  { id: 'prores', label: 'MOV · ProRes 4444', detail: 'Qualité master pour le montage et la diffusion', group: 'Vidéos transparentes', alpha: true, still: false, ffmpeg: true, audio: true },
  { id: 'qtrle', label: 'MOV · Animation', detail: 'QuickTime Animation sans perte, lu par tous les logiciels de montage (fichier lourd)', group: 'Vidéos transparentes', alpha: true, still: false, ffmpeg: true, audio: true },
  { id: 'avi', label: 'AVI · UT Video', detail: 'Sans perte, pour vMix et les logiciels Windows (codec UT Video requis pour Premiere)', group: 'Vidéos transparentes', alpha: true, still: false, ffmpeg: true, audio: true },
  { id: 'gif', label: 'GIF', detail: 'Animation pour les réseaux et les messageries', group: 'Vidéos transparentes', alpha: true, still: false, ffmpeg: true, audio: false },
];

export function formatDef(id: ExportFormat) {
  return FORMATS.find((f) => f.id === id)!;
}

/** Images exportées pour une plage (fin exclue). */
export function rangeFrames(scene: Scene, range: ExportRange): [number, number] {
  if (range === 'in') return [0, Math.max(1, scene.inEnd)];
  if (range === 'out') return [Math.min(scene.outStart, scene.duration - 1), scene.duration];
  return [0, scene.duration];
}

export interface ExportOptions {
  scene: Scene;
  format: ExportFormat;
  range: ExportRange;
  /** Image exportée pour les formats « une image ». */
  frame: number;
  /** 1 = taille du synthé, 0.5 = moitié… */
  scale: number;
  /** Fond des formats sans transparence. */
  background: string;
  audio: boolean;
}

export interface ExportProgress {
  done: number;
  total: number;
  phase: 'render' | 'encode';
}

export interface ExportResult {
  ok: boolean;
  path?: string;
  bytes?: number;
  error?: string;
  canceled?: boolean;
}

function even(n: number) {
  return Math.max(2, Math.round(n / 2) * 2);
}

function safeName(s: string) {
  return s.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Synthé';
}

function toBlob(c: HTMLCanvasElement, type: string, q?: number) {
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image vide'))), type, q));
}

// Une seule application Pixi d'export, gardée pour toute la session : détruire une application Pixi
// pendant que d'autres tournent (éditeur, moniteurs) abîme leurs ressources partagées.
let shared: { app: Application; holder: Container } | null = null;

async function exportApp() {
  if (shared) return shared;
  const app = new Application();
  await app.init({ width: 16, height: 16, preference: 'webgl', backgroundAlpha: 0, antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: 1 });
  app.ticker.stop();
  const holder = new Container();
  app.stage.addChild(holder);
  shared = { app, holder };
  return shared;
}

/** Rendu hors écran d'un synthé, image par image, à la taille demandée. */
class FrameRenderer {
  app!: Application;
  holder!: Container;
  renderer = new SceneRenderer({ frameAccurate: true });
  canvas = document.createElement('canvas');
  ctx!: CanvasRenderingContext2D;
  constructor(
    public scene: Scene,
    public width: number,
    public height: number,
    public scale: number,
    public background: string | null,
  ) {}

  async init() {
    ({ app: this.app, holder: this.holder } = await exportApp());
    this.app.renderer.resize(this.width, this.height);
    this.app.renderer.background.color = this.background ?? '#000000';
    this.app.renderer.background.alpha = this.background ? 1 : 0;
    this.holder.scale.set(this.scale);
    this.holder.addChild(this.renderer.root);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  async frame(t: number) {
    const clock = t / this.scene.fps;
    this.renderer.render(this.scene, t, undefined, this.scale, clock);
    // Une vidéo qui se charge ou cherche son image : on attend puis on redessine (le chargement peut lancer une recherche).
    for (let n = 0; n < 4 && this.renderer.needsSettle(); n++) {
      await this.renderer.settle();
      this.renderer.render(this.scene, t, undefined, this.scale, clock);
    }
    this.renderer.refreshVideos();
    this.app.renderer.render(this.app.stage);
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.drawImage(this.app.canvas, 0, 0);
    return this.ctx;
  }

  destroy() {
    this.holder?.removeChild(this.renderer.root);
    this.renderer.destroy();
  }
}

/** Sons du synthé à mixer dans la vidéo : calques son visibles, calés sur la plage exportée. */
function audioTracks(scene: Scene, start: number) {
  const out: { path: string; delay: number; volume: number; loop: boolean }[] = [];
  for (const l of scene.layers) {
    if (l.kind !== 'audio' || !l.visible || !l.mediaPath) continue;
    const vol = evalProp(l.props.volume ?? { value: 100, keys: [] }, Math.max(l.startFrame, start));
    out.push({ path: l.mediaPath, delay: (l.startFrame - start) / scene.fps, volume: Math.max(0, vol / 100), loop: l.loop });
  }
  return out;
}

/**
 * Exporte le synthé. `choose` est appelée avant le rendu pour demander la destination.
 * Annulation par `signal`.
 */
export async function runExport(opts: ExportOptions, onProgress: (p: ExportProgress) => void, signal: AbortSignal): Promise<ExportResult> {
  const def = formatDef(opts.format);
  const { scene } = opts;
  const width = even(scene.width * opts.scale);
  const height = even(scene.height * opts.scale);
  const api = window.incruste?.exporter;
  const name = safeName(scene.name);
  const background = def.alpha ? null : opts.background;

  // Destination
  let target: { file?: string; dir?: string; prefix?: string } | null = null;
  if (api) {
    target = await api.choose(opts.format, name);
    if (!target) return { ok: false, canceled: true };
  } else if (!def.still) return { ok: false, error: "Les exports vidéo demandent l'application de bureau" };

  const fr = new FrameRenderer(scene, width, height, opts.scale, background);
  await fr.init();
  try {
    // Une seule image
    if (def.still) {
      onProgress({ done: 0, total: 1, phase: 'render' });
      await fr.frame(opts.frame);
      const blob = await toBlob(fr.canvas, def.id === 'png' ? 'image/png' : 'image/jpeg', 0.95);
      if (api && target?.file) {
        await api.write(target.file, await blob.arrayBuffer());
        onProgress({ done: 1, total: 1, phase: 'render' });
        return { ok: true, path: target.file, bytes: blob.size };
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${name}.${def.id === 'png' ? 'png' : 'jpg'}`;
      a.click();
      return { ok: true, path: a.download, bytes: blob.size };
    }

    const [start, end] = rangeFrames(scene, opts.range);
    const total = end - start;

    // Séquence PNG : une image par fichier
    if (def.id === 'pngseq') {
      const digits = Math.max(5, String(end).length);
      for (let i = 0; i < total; i++) {
        if (signal.aborted) return { ok: false, canceled: true };
        await fr.frame(start + i);
        const blob = await toBlob(fr.canvas, 'image/png');
        await api!.write(`${target!.dir}/${target!.prefix}_${String(i).padStart(digits, '0')}.png`, await blob.arrayBuffer());
        onProgress({ done: i + 1, total, phase: 'render' });
      }
      return { ok: true, path: target!.dir };
    }

    // Vidéo : les images partent vers FFmpeg
    const job = await api!.start({
      format: def.id,
      file: target!.file!,
      width,
      height,
      fps: scene.fps,
      duration: total / scene.fps,
      audio: opts.audio && def.audio ? audioTracks(scene, start) : [],
    });
    if (typeof job !== 'number') return { ok: false, error: job.error };
    for (let i = 0; i < total; i++) {
      if (signal.aborted) {
        await api!.cancel(job);
        return { ok: false, canceled: true };
      }
      const ctx = await fr.frame(start + i);
      const data = ctx.getImageData(0, 0, width, height).data;
      const r = await api!.frame(job, data.buffer);
      if (!r.ok) {
        await api!.cancel(job);
        return { ok: false, error: r.error };
      }
      onProgress({ done: i + 1, total, phase: 'render' });
    }
    onProgress({ done: total, total, phase: 'encode' });
    const res = await api!.finish(job);
    return res.ok ? { ok: true, path: res.file, bytes: res.bytes } : { ok: false, error: res.error };
  } finally {
    fr.destroy();
  }
}
