import { useEffect, useRef, useState } from 'react';
import { defaultProps, ensureProps, prop } from './model/anim';
import { AUDIO_EXT, VIDEO_EXT, setMediaBase } from './render/media';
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

declare global {
  interface Window {
    incruste?: {
      saveProject: (json: string, path: string | null) => Promise<string | null>;
      openProject: () => Promise<{ path: string; json: string } | null>;
      platform: string;
      pathForFile?: (f: File) => string;
      output: {
        sendProject: (p: Project) => void;
        sendLive: (l: unknown) => void;
        allowMedia?: (path: string) => void;
        info: () => Promise<OutputInfo>;
        openScreen: (opts: { displayId: number; bg: string } | null) => Promise<boolean>;
        onClients: (cb: (n: number) => void) => void;
        onScreenClosed: (cb: () => void) => void;
      };
    };
  }
}

async function saveProject() {
  const s = useStore.getState();
  const json = JSON.stringify(s.project, null, 1);
  if (window.incruste) {
    const path = await window.incruste.saveProject(json, s.filePath);
    if (path) s.set({ filePath: path, dirty: false, status: `Enregistré : ${path}` });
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

async function openProject(fileInput: HTMLInputElement | null) {
  if (window.incruste) {
    const r = await window.incruste.openProject();
    if (!r) return;
    const p = parseProject(r.json);
    if (p) useStore.getState().loadProject(p, r.path);
    else useStore.getState().set({ status: 'Fichier de projet illisible' });
  } else fileInput?.click();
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

function readMedia(file: File, kind: 'video' | 'audio'): Promise<{ url: string; w: number; h: number; duration: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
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

/** Ajoute une vidéo ou un son au synthé : la lecture démarre à la tête de lecture. */
async function placeMedia(file: File, kind: 'video' | 'audio', x?: number, y?: number) {
  const info = await readMedia(file, kind);
  const st = useStore.getState();
  const path = window.incruste?.pathForFile?.(file) || undefined;
  if (path) window.incruste?.output.allowMedia?.(path);
  else useStore.getState().set({ status: 'Version navigateur : le média ne sera pas enregistré avec le projet' });
  const common = {
    name: file.name.replace(/\.[^.]+$/, ''),
    fileName: file.name,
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
          { label: 'Enregistrer', key: 'Ctrl+S', run: saveProject },
          null,
          { label: 'Importer une image, une vidéo ou un son…', run: () => window.dispatchEvent(new CustomEvent('incruste:import-image', { detail: {} })) },
          { label: 'Exporter (PNG, ProRes, MP4) · bientôt', run: () => {}, disabled: true },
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

  // Le projet est envoyé aux sorties à chaque modification (au plus 5 fois par seconde).
  useEffect(() => {
    const out = window.incruste?.output;
    if (!out) return;
    out.info().then((i) => i.port && setMediaBase(`http://localhost:${i.port}`));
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
        saveProject();
        return;
      }
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openProject(fileInput.current);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        s.setMode(s.mode === 'editor' ? 'sequence' : 'editor');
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
      <div className="main">{mode === 'editor' ? <EditorView /> : <SequenceView />}</div>
      <StatusBar />
      <input
        ref={fileInput}
        type="file"
        accept=".incruste,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const p = parseProject(await f.text());
          if (p) useStore.getState().loadProject(p, null);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp,video/*,audio/*,.webm,.mov,.mp4,.mp3,.wav,.m4a,.ogg"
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
