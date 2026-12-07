import { useEffect, useRef, useState } from 'react';
import { defaultProps, ensureProps, prop } from './model/anim';
import { AUDIO_EXT, CONVERT_EXT, VIDEO_EXT, mediaUrl, setMediaBase } from './render/media';
import { ExportDialog } from './export/ExportDialog';
import { logicEngine, useLogic } from './logic/engine';
import { LogicView } from './logic/LogicView';
import { getTextVars } from './render/textVars';
import { missingFonts, primaryFamily, syncFonts } from './render/fonts';
import { demoProject } from './model/demo';
import type { Project } from './model/types';
import { EditorCanvas } from './render/EditorCanvas';
import { SequenceView } from './sequence/SequenceView';
import { usePlayout } from './sequence/playout';
import { currentScene, useStore } from './store';
import { Icon } from './ui/icons';
import { LayersPanel, ScenesPanel } from './ui/LayersPanel';
import { LibraryPanel } from './ui/LibraryPanel';
import { PropertiesPanel } from './ui/PropertiesPanel';
import { Timeline } from './ui/Timeline';
import { TOOLS, Toolbar } from './ui/Toolbar';
import { Splitter } from './ui/widgets';

export interface OutputInfo {
  port?: number;
  error?: string;
  url: string | null;
  clients: number;
  displays: { id: number; label: string; primary: boolean }[];
  screenOpen: boolean;
}

type SaveResult = { path: string | null; missing?: string[]; files?: number; error?: string } | null;
type OpenResult = { path: string; json: string | null; missing?: string[]; packaged?: boolean; error?: string } | null;

declare global {
  interface Window {
    incruste?: {
      saveProject: (json: string, path: string | null) => Promise<SaveResult>;
      openProject: () => Promise<OpenResult>;
      openProjectPath?: (path: string) => Promise<OpenResult>;
      logic?: {
        socialTest: (opts: { pageId: string; token: string }) => Promise<{ ok: boolean; page?: string; lives?: { id: string; title: string }[]; error?: string }>;
        socialStart: (id: string, opts: { liveId: string; pageId: string; token: string; kind: string }) => void;
        socialStop: (id: string) => void;
        onSocialEvent: (cb: (id: string, ev: { type: string; data?: unknown; text?: string }) => void) => void;
        readFile: (path: string, since?: number) => Promise<{ text?: string; mtime?: number; unchanged?: boolean; error?: string }>;
        chooseFile: () => Promise<string | null>;
      };
      media?: {
        convert: (path: string) => Promise<{ path?: string; cached?: boolean; error?: string }>;
        onConvertProgress: (cb: (path: string, progress: number) => void) => void;
      };
      exporter?: {
        check: () => Promise<{ ok: boolean; version?: string }>;
        choose: (format: string, name: string) => Promise<{ file?: string; dir?: string; prefix?: string } | null>;
        start: (opts: unknown) => Promise<number | { error: string }>;
        frame: (id: number, buf: ArrayBuffer) => Promise<{ ok: boolean; error?: string }>;
        finish: (id: number) => Promise<{ ok: boolean; file?: string; bytes?: number; error?: string }>;
        cancel: (id: number) => Promise<void>;
        write: (file: string, buf: ArrayBuffer) => Promise<boolean>;
        reveal: (path: string) => Promise<void>;
      };
      platform: string;
      pathForFile?: (f: File) => string;
      output: {
        sendProject: (p: Project) => void;
        sendLive: (l: unknown) => void;
        sendVars?: (v: Record<string, string>) => void;
        allowMedia?: (path: string) => void;
        info: () => Promise<OutputInfo>;
        openScreen: (opts: { displayId: number; bg: string } | null) => Promise<boolean>;
        onClients: (cb: (n: number) => void) => void;
        onScreenClosed: (cb: () => void) => void;
      };
    };
  }
}

/** Copie du projet à enregistrer : seules les polices encore utilisées par un texte partent dans le paquet. */
function projectForSave(p: Project): Project {
  const used = new Set<string>();
  for (const sc of p.scenes) for (const l of sc.layers) if (l.kind === 'text') used.add(primaryFamily(l.fontFamily));
  return { ...p, fonts: (p.fonts ?? []).filter((f) => used.has(f.family)) };
}

async function saveProject(saveAs = false) {
  const s = useStore.getState();
  const json = JSON.stringify(projectForSave(s.project), null, 1);
  if (window.incruste) {
    s.set({ status: 'Enregistrement du paquet…' });
    const r = await window.incruste.saveProject(json, saveAs ? null : s.filePath);
    if (!r) return s.set({ status: 'Enregistrement annulé' });
    if (!r.path) return s.set({ status: `Échec de l'enregistrement : ${r.error ?? 'erreur inconnue'}` });
    const n = r.files ?? 0;
    s.set({
      filePath: r.path,
      dirty: false,
      status: `Paquet enregistré : ${r.path} · ${n} fichier${n > 1 ? 's' : ''} embarqué${n > 1 ? 's' : ''}`,
    });
    if (r.missing?.length)
      s.set({
        notice: {
          title: 'Paquet enregistré, mais des fichiers manquent',
          sections: [
            {
              heading: 'Fichiers introuvables, non inclus dans le paquet',
              items: r.missing,
              hint: 'Ils ont été déplacés ou supprimés depuis leur import. Remplace-les dans les calques concernés, puis enregistre à nouveau.',
            },
          ],
        },
      });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `${s.project.name}.incruste`;
    a.click();
    s.set({ dirty: false, status: 'Projet téléchargé' });
  }
}

function parseProject(json: string): Project | null {
  try {
    const p = JSON.parse(json) as Project;
    if (p.version !== 1 || !Array.isArray(p.scenes)) return null;
    return p;
  } catch {
    return null;
  }
}

/** Autorise la sortie (OBS, vMix, second écran) à lire les fichiers du projet. */
function allowProjectMedia(p: Project) {
  const allow = window.incruste?.output.allowMedia;
  if (!allow) return;
  for (const sc of p.scenes) for (const l of sc.layers) if ('mediaPath' in l && l.mediaPath) allow(l.mediaPath);
  for (const f of p.fonts ?? []) if (f.mediaPath) allow(f.mediaPath);
}

/** Prévient si le projet ouvert utilise des fichiers ou des polices absents de cet ordinateur. */
function warnMissing(p: Project, files: string[]) {
  const sections: { heading: string; items: string[]; hint?: string }[] = [];
  if (files.length)
    sections.push({
      heading: 'Fichiers introuvables',
      items: files,
      hint: 'Le projet a été enregistré sans eux, ou dans un ancien format. Remplace-les dans les calques concernés.',
    });
  const fonts = missingFonts(p);
  if (fonts.length)
    sections.push({
      heading: 'Polices absentes de cet ordinateur',
      items: fonts.map((f) => `${f.family} · ${f.layers.join(', ')}`),
      hint: 'Ces textes s\'affichent avec une police de remplacement. Installe la police ou importe-la dans le projet (panneau Texte › Importer une police) pour qu\'elle voyage avec le paquet.',
    });
  if (sections.length) useStore.getState().set({ notice: { title: 'Éléments manquants dans ce projet', sections } });
}

function loadOpened(r: OpenResult) {
  if (!r) return;
  const st = useStore.getState();
  const p = r.json ? parseProject(r.json) : null;
  if (!p) return st.set({ status: `Impossible d'ouvrir ce fichier${r.error ? ` : ${r.error}` : ''}` });
  allowProjectMedia(p);
  st.loadProject(p, r.path);
  st.set({ status: `${r.packaged ? 'Paquet ouvert' : 'Projet ouvert (ancien format)'} : ${r.path}` });
  // Les polices embarquées doivent d'abord charger : on vérifie juste après.
  setTimeout(() => warnMissing(p, r.missing ?? []), 600);
}

async function openProject(fileInput: HTMLInputElement | null) {
  if (window.incruste) loadOpened(await window.incruste.openProject());
  else fileInput?.click();
}

function readImage(file: File): Promise<{ src: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const src = fr.result as string;
      const img = new Image();
      img.onload = () => resolve({ src, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = reject;
      img.src = src;
    };
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}

function readMedia(file: File | string, kind: 'video' | 'audio'): Promise<{ url: string; w: number; h: number; duration: number }> {
  return new Promise((resolve) => {
    const url = typeof file === 'string' ? file : URL.createObjectURL(file);
    const el = document.createElement(kind);
    el.preload = 'metadata';
    el.onloadedmetadata = () =>
      resolve({
        url,
        w: el instanceof HTMLVideoElement ? el.videoWidth : 0,
        h: el instanceof HTMLVideoElement ? el.videoHeight : 0,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
      });
    el.onerror = () => resolve({ url, w: 1280, h: 720, duration: 0 });
    el.src = url;
  });
}

let convertingName = '';

/** Ajoute une vidéo ou un son au synthé : la lecture démarre à la tête de lecture. */
async function placeMedia(file: File, kind: 'video' | 'audio', x?: number, y?: number) {
  const st = useStore.getState();
  let path = window.incruste?.pathForFile?.(file) || undefined;
  let fileName = file.name;
  let info: Awaited<ReturnType<typeof readMedia>>;
  let after = '';
  if (kind === 'video' && path && CONVERT_EXT.test(file.name) && window.incruste?.media) {
    // MOV (ProRes…), AVI, MKV… : convertis une fois en WebM (transparence et son gardés), puis gardés en cache.
    convertingName = file.name;
    st.set({ status: `Conversion de ${file.name}…` });
    const r = await window.incruste.media.convert(path);
    convertingName = '';
    if (!r.path) {
      st.set({ status: `Impossible de convertir ${file.name} : ${r.error ?? 'erreur inconnue'}` });
      return;
    }
    path = r.path;
    fileName = file.name.replace(/\.[^.]+$/, '') + '.webm';
    window.incruste.output.allowMedia?.(path);
    info = await readMedia(mediaUrl({ mediaPath: path }), kind);
    after = `${file.name} converti en WebM${r.cached ? ' (déjà converti)' : ''} et ajouté`;
  } else {
    info = await readMedia(file, kind);
    if (path) window.incruste?.output.allowMedia?.(path);
    else st.set({ status: 'Version navigateur : le média ne sera pas enregistré avec le projet' });
  }
  const common = {
    name: file.name.replace(/\.[^.]+$/, ''),
    fileName,
    mediaPath: path,
    src: path ? undefined : info.url,
    startFrame: st.time,
    mediaDuration: info.duration,
    loop: false,
  };
  if (kind === 'video') {
    const sc = currentScene(st);
    const fit = Math.min(1, sc.width / (info.w || 1), sc.height / (info.h || 1));
    const w = Math.round((info.w || 1280) * fit);
    const h = Math.round((info.h || 720) * fit);
    const px = x ?? (sc.width - w) / 2;
    const py = y ?? (sc.height - h) / 2;
    st.addLayer('video', Math.round(px), Math.round(py), {
      ...common,
      naturalW: info.w,
      naturalH: info.h,
      muted: false,
      props: defaultProps({ x: prop(Math.round(px)), y: prop(Math.round(py)), width: prop(w), height: prop(h) }),
    } as never);
  } else {
    st.addLayer('audio', 0, 0, common as never);
  }
  if (after) st.set({ status: after });
}

function mediaKind(f: File): 'image' | 'video' | 'audio' | null {
  if (f.type.startsWith('image/')) return 'image';
  if (f.type.startsWith('video/') || VIDEO_EXT.test(f.name)) return 'video';
  if (f.type.startsWith('audio/') || AUDIO_EXT.test(f.name)) return 'audio';
  return null;
}

async function importFile(f: File, x?: number, y?: number) {
  const k = mediaKind(f);
  if (k === 'image') await placeImage(f, x, y);
  else if (k === 'video' || k === 'audio') await placeMedia(f, k, x, y);
  else useStore.getState().set({ status: `Format non pris en charge : ${f.name}` });
}

async function placeImage(file: File, x = 760, y = 340) {
  const { src, w, h } = await readImage(file);
  const fit = Math.min(1, 800 / w, 600 / h);
  useStore.getState().addLayer('image', Math.round(x), Math.round(y), {
    name: file.name.replace(/\.[^.]+$/, ''),
    src,
    naturalW: w,
    naturalH: h,
    props: defaultProps({ x: prop(Math.round(x)), y: prop(Math.round(y)), width: prop(Math.round(w * fit)), height: prop(Math.round(h * fit)) }),
  });
}

function Menu({ label, items }: { label: string; items: ({ label: string; key?: string; run: () => void; disabled?: boolean } | null)[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="menu" onMouseLeave={() => setOpen(false)}>
      <button className={`menu-btn ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className="menu-pop">
          {items.map((it, i) =>
            it ? (
              <button
                key={i}
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.run();
                }}
              >
                <span>{it.label}</span>
                {it.key && <kbd>{it.key}</kbd>}
              </button>
            ) : (
              <div key={i} className="menu-sep" />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function TopBar({ fileInput }: { fileInput: React.RefObject<HTMLInputElement | null> }) {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const project = useStore((s) => s.project);
  const dirty = useStore((s) => s.dirty);
  const past = useStore((s) => s.past.length);
  const future = useStore((s) => s.future.length);
  const live = usePlayout((s) => s.live.filter((l) => l.phase !== 'out').length);
  const st = useStore.getState;
  return (
    <div className="topbar">
      <div className="brand">
        <span className="brand-mark" />
        Incruste
      </div>
      <Menu
        label="Fichier"
        items={[
          { label: 'Nouveau projet (démo)', run: () => st().loadProject(demoProject(), null) },
          { label: 'Ouvrir…', key: 'Ctrl+O', run: () => openProject(fileInput.current) },
          { label: 'Enregistrer', key: 'Ctrl+S', run: () => saveProject() },
          { label: 'Enregistrer sous…', key: 'Ctrl+Maj+S', run: () => saveProject(true) },
          null,
          { label: 'Importer une image, une vidéo ou un son…', run: () => window.dispatchEvent(new CustomEvent('incruste:import-image', { detail: {} })) },
          { label: 'Exporter (PNG, WebM, ProRes, MP4, GIF)…', key: 'Ctrl+E', run: () => st().set({ exportOpen: true }) },
        ]}
      />
      <Menu
        label="Édition"
        items={[
          { label: 'Annuler', key: 'Ctrl+Z', run: () => st().undo(), disabled: past === 0 },
          { label: 'Rétablir', key: 'Ctrl+Maj+Z', run: () => st().redo(), disabled: future === 0 },
          null,
          { label: 'Dupliquer le calque', key: 'Ctrl+D', run: () => st().selectedLayerId && st().duplicateLayer(st().selectedLayerId!) },
          { label: 'Supprimer', key: 'Suppr', run: () => st().selectedLayerId && st().deleteLayer(st().selectedLayerId!) },
        ]}
      />
      <Menu
        label="Affichage"
        items={[
          { label: 'Zones de sécurité', run: () => st().set({ showSafe: !st().showSafe }) },
          { label: 'Grille', run: () => st().set({ showGrid: !st().showGrid }) },
          { label: 'Ajuster à la fenêtre', key: 'Maj+F', run: () => (st().set({ zoom: 'fit' }), window.dispatchEvent(new Event('incruste:fit'))) },
        ]}
      />
      <div className="mode-switch">
        <button className={mode === 'editor' ? 'on' : ''} onClick={() => setMode('editor')}>
          Éditeur
        </button>
        <button className={mode === 'sequence' ? 'on' : ''} onClick={() => setMode('sequence')}>
          Séquence
          {live > 0 && <span className="live-pill">DIRECT</span>}
        </button>
        <button className={mode === 'logic' ? 'on' : ''} onClick={() => setMode('logic')}>
          Logique
          <LogicLamp />
        </button>
      </div>
      <div className="topbar-right">
        <span className="project-name">
          {project.name}
          {dirty && <span className="dirty-dot" data-tip="Modifications non enregistrées" />}
        </span>
      </div>
    </div>
  );
}

function CanvasBar() {
  const scene = useStore(currentScene);
  const zoom = useStore((s) => s.zoom);
  const showSafe = useStore((s) => s.showSafe);
  const showGrid = useStore((s) => s.showGrid);
  const set = useStore((s) => s.set);
  return (
    <div className="canvas-bar">
      <span className="muted small">
        {scene.name} · {scene.width}×{scene.height} · {scene.fps} i/s
      </span>
      <span className="grow" />
      <button className={`icon-btn ${showSafe ? 'on' : ''}`} data-tip="Zones de sécurité titre / action" onClick={() => set({ showSafe: !showSafe })}>
        <Icon.safe />
      </button>
      <button className={`icon-btn ${showGrid ? 'on' : ''}`} data-tip="Grille" onClick={() => set({ showGrid: !showGrid })}>
        <Icon.grid />
      </button>
      <button
        className="icon-btn"
        data-tip="Ajuster  Maj+F"
        onClick={() => {
          set({ zoom: 'fit' });
          window.dispatchEvent(new Event('incruste:fit'));
        }}
      >
        <Icon.fit />
      </button>
      <span className="mono small zoom-label">{zoom === 'fit' ? 'Ajusté' : `${Math.round(zoom * 100)} %`}</span>
    </div>
  );
}

function EditorView() {
  const [leftW, setLeftW] = useState(250);
  const [rightW, setRightW] = useState(310);
  const [tlH, setTlH] = useState(330);
  return (
    <div
      className="editor"
      style={{ gridTemplateColumns: `44px ${leftW}px 4px 1fr 4px ${rightW}px`, gridTemplateRows: `1fr 4px ${tlH}px` }}
    >
      <Toolbar />
      <div className="left-col">
        <ScenesPanel />
        <LayersPanel />
        <LibraryPanel />
      </div>
      <Splitter dir="x" onDrag={(d) => setLeftW((w) => Math.max(180, Math.min(420, w + d)))} />
      <div className="center">
        <CanvasBar />
        <EditorCanvas />
      </div>
      <Splitter dir="x" onDrag={(d) => setRightW((w) => Math.max(240, Math.min(480, w - d)))} />
      <PropertiesPanel />
      <div className="tl-split">
        <Splitter dir="y" onDrag={(d) => setTlH((h) => Math.max(160, Math.min(640, h - d)))} />
      </div>
      <div className="tl-area">
        <Timeline />
      </div>
    </div>
  );
}

function LogicLamp() {
  const running = useLogic((s) => s.running);
  const pending = useLogic((s) => s.moderation.length);
  if (!running) return null;
  return <span className="logic-pill">{pending > 0 ? pending : 'ON'}</span>;
}

function NoticeDialog() {
  const notice = useStore((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useStore.getState().set({ notice: null });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notice]);
  if (!notice) return null;
  const close = () => useStore.getState().set({ notice: null });
  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">
          <span className="modal-warn">!</span>
          {notice.title}
        </div>
        {notice.sections.map((sec) => (
          <div key={sec.heading} className="modal-section">
            <div className="modal-heading">{sec.heading}</div>
            <ul>
              {sec.items.map((it) => (
                <li key={it}>{it}</li>
              ))}
            </ul>
            {sec.hint && <p className="modal-hint">{sec.hint}</p>}
          </div>
        ))}
        <div className="modal-actions">
          <button className="btn primary" onClick={close} autoFocus>
            Compris
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusBar() {
  const status = useStore((s) => s.status);
  const tool = useStore((s) => s.tool);
  const mode = useStore((s) => s.mode);
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const loop = () => {
      frames++;
      const now = performance.now();
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="statusbar">
      <span>{status}</span>
      <span className="grow" />
      {mode === 'editor' && <span>Outil : {TOOLS.find((t) => t.id === tool)?.label}</span>}
      <span className={`perf ${fps < 45 ? 'warn' : ''}`}>{fps} i/s</span>
      <span>Incruste 0.1 · V1 en construction</span>
    </div>
  );
}

export function App() {
  const mode = useStore((s) => s.mode);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef<{ x?: number; y?: number; layerId?: string }>({});

  // Horloge commune : lecture de l'éditeur + moteur de diffusion.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = useStore.getState();
      if (s.playing && s.mode === 'editor') {
        const sc = currentScene(s);
        acc += dt * sc.fps;
        if (acc >= 1) {
          const step = Math.floor(acc);
          acc -= step;
          let t = s.time + step;
          if (t > sc.duration) {
            if (s.loopPlayback) t = 0;
            else {
              t = sc.duration;
              s.setPlaying(false);
            }
          }
          s.set({ time: t });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Moteur de diffusion : minuterie indépendante de l'affichage, pour que l'antenne continue
  // même quand la fenêtre d'Incruste est réduite ou cachée par la fenêtre plein écran.
  useEffect(() => {
    let last = performance.now();
    let lastLive: unknown = null;
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      usePlayout.getState().tick(dt, useStore.getState().project.scenes);
      // Pousse l'état du direct vers les sorties (OBS, vMix, second écran).
      const live = usePlayout.getState().live;
      if (live !== lastLive) {
        lastLive = live;
        window.incruste?.output.sendLive(live);
      }
    }, 1000 / 120);
    return () => clearInterval(id);
  }, []);

  // Moteur de la logique visuelle (variables disponibles dans les textes dès l'ouverture).
  useEffect(() => {
    logicEngine();
  }, []);

  // Progression des conversions de vidéos à l'import.
  useEffect(() => {
    window.incruste?.media?.onConvertProgress((_p, v) => {
      if (convertingName) useStore.getState().set({ status: `Conversion de ${convertingName} : ${Math.round(v * 100)} %` });
    });
  }, []);

  // Polices du projet : chargées dès qu'elles apparaissent (import, ouverture d'un paquet).
  useEffect(() => {
    syncFonts(useStore.getState().project.fonts);
    return useStore.subscribe((s, prev) => {
      if (s.project.fonts !== prev.project.fonts) syncFonts(s.project.fonts);
    });
  }, []);

  // Le projet est envoyé aux sorties à chaque modification (au plus 5 fois par seconde).
  useEffect(() => {
    const out = window.incruste?.output;
    if (!out) return;
    out.info().then((i) => {
      if (i.port) setMediaBase(`http://localhost:${i.port}`);
      out.sendVars?.(getTextVars());
      syncFonts(useStore.getState().project.fonts);
    });
    out.sendProject(useStore.getState().project);
    let timer = 0;
    const unsub = useStore.subscribe((s, prev) => {
      if (s.project === prev.project || timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        out.sendProject(useStore.getState().project);
      }, 200);
    });
    return () => {
      unsub();
      clearTimeout(timer);
    };
  }, []);

  // Raccourcis clavier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt instanceof HTMLInputElement || tgt instanceof HTMLTextAreaElement || tgt instanceof HTMLSelectElement) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      // Une fenêtre est ouverte : les raccourcis de l'éditeur et du direct sont suspendus.
      if (s.exportOpen || s.notice) return;
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        s.set({ exportOpen: true });
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveProject(e.shiftKey);
        return;
      }
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openProject(fileInput.current);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        s.setMode(s.mode === 'editor' ? 'sequence' : s.mode === 'sequence' ? 'logic' : 'editor');
        return;
      }
      if (s.mode !== 'editor') return;
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (s.selectedLayerId) s.duplicateLayer(s.selectedLayerId);
        return;
      }
      if (mod) return;
      const tool = TOOLS.find((t) => t.key.toLowerCase() === e.key.toLowerCase());
      if (tool) {
        s.setTool(tool.id);
        return;
      }
      const sc = currentScene(s);
      switch (e.key) {
        case ' ':
          e.preventDefault();
          s.setPlaying(!s.playing);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          s.setTime(s.time - (e.shiftKey ? 10 : 1));
          break;
        case 'ArrowRight':
          e.preventDefault();
          s.setTime(s.time + (e.shiftKey ? 10 : 1));
          break;
        case 'Home':
          s.setTime(0);
          break;
        case 'End':
          s.setTime(sc.duration);
          break;
        case 'F':
          s.set({ zoom: 'fit' });
          window.dispatchEvent(new Event('incruste:fit'));
          break;
        case 'Delete':
        case 'Backspace':
          if (s.selectedKey) s.deleteKey(s.selectedKey);
          else if (s.selectedLayerId) s.deleteLayer(s.selectedLayerId);
          break;
        case 'Escape':
          s.select(null);
          s.selectKey(null);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Import d'images (outil Image, menu, glisser-déposer).
  useEffect(() => {
    const onImport = (e: Event) => {
      imageTarget.current = (e as CustomEvent).detail ?? {};
      imageInput.current?.click();
    };
    const onReplace = (e: Event) => {
      imageTarget.current = (e as CustomEvent).detail ?? {};
      imageInput.current?.click();
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDrop = async (e: DragEvent) => {
      const pkg = [...(e.dataTransfer?.files ?? [])].find((f) => /\.incruste$/i.test(f.name));
      const pkgPath = pkg && window.incruste?.pathForFile?.(pkg);
      if (pkgPath && window.incruste?.openProjectPath) {
        e.preventDefault();
        loadOpened(await window.incruste.openProjectPath(pkgPath));
        return;
      }
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => mediaKind(f));
      if (!files.length) return;
      e.preventDefault();
      useStore.getState().setMode('editor');
      for (const f of files) await importFile(f);
    };
    window.addEventListener('incruste:import-image', onImport);
    window.addEventListener('incruste:replace-image', onReplace);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('incruste:import-image', onImport);
      window.removeEventListener('incruste:replace-image', onReplace);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div className="app">
      <TopBar fileInput={fileInput} />
      <div className="main">{mode === 'editor' ? <EditorView /> : mode === 'sequence' ? <SequenceView /> : <LogicView />}</div>
      <StatusBar />
      <NoticeDialog />
      <ExportDialog />
      <input
        ref={fileInput}
        type="file"
        accept=".incruste,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const p = parseProject(await f.text());
          e.target.value = '';
          if (!p) return useStore.getState().set({ status: 'Fichier de projet illisible (la version navigateur lit seulement les anciens projets)' });
          useStore.getState().loadProject(p, null);
          setTimeout(() => warnMissing(p, []), 600);
        }}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp,video/*,audio/*,.webm,.mov,.mp4,.avi,.mkv,.mxf,.mp3,.wav,.m4a,.ogg"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const tgt = imageTarget.current;
          if (tgt.layerId) {
            const { src, w, h } = await readImage(f);
            useStore.getState().updateLayer(tgt.layerId, { src, naturalW: w, naturalH: h } as never);
          } else await importFile(f, tgt.x, tgt.y);
        }}
      />
    </div>
  );
}
