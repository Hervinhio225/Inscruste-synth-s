import { create } from 'zustand';
import { defaultProps, ensureProps, evalProp, getProp, prop, uid } from './model/anim';
import { newEffect } from './model/effects';
import { ACCENT, demoProject, emptyScene } from './model/demo';
import type { EaseName, Effect, Layer, LayerKind, Project, ProjectFont, PropPath, RundownItem, Scene } from './model/types';

export type Mode = 'editor' | 'sequence' | 'logic';
export type Tool = 'select' | 'text' | 'rect' | 'ellipse' | 'image' | 'mask' | 'hand' | 'zoom';

export interface KeyRef {
  layerId: string;
  prop: PropPath;
  keyId: string;
}

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  lastCoalesce: { key: string; at: number } | null;
  filePath: string | null;
  dirty: boolean;

  mode: Mode;
  tool: Tool;
  sceneId: string;
  selectedLayerId: string | null;
  selectedKey: KeyRef | null;
  expanded: Record<string, boolean>;
  time: number;
  playing: boolean;
  loopPlayback: boolean;
  showSafe: boolean;
  showGrid: boolean;
  zoom: number | 'fit';
  status: string;
  /** Fenêtre d'avertissement (fichiers ou polices manquants…). */
  exportOpen: boolean;
  notice: { title: string; sections: { heading: string; items: string[]; hint?: string }[] } | null;

  // --- actions
  mutate: (fn: (p: Project) => void, coalesce?: string) => void;
  undo: () => void;
  redo: () => void;
  setMode: (m: Mode) => void;
  setTool: (t: Tool) => void;
  setScene: (id: string) => void;
  select: (id: string | null) => void;
  selectKey: (k: KeyRef | null) => void;
  toggleExpanded: (id: string) => void;
  setTime: (t: number) => void;
  setPlaying: (p: boolean) => void;
  set: (partial: Partial<State>) => void;

  setPropValue: (layerId: string, name: PropPath, v: number, coalesce?: string) => void;
  toggleKey: (layerId: string, name: PropPath) => void;
  moveKey: (k: KeyRef, t: number) => void;
  setKeyEase: (k: KeyRef, ease: EaseName) => void;
  deleteKey: (k: KeyRef) => void;
  updateLayer: (layerId: string, patch: Partial<Layer>, coalesce?: string) => void;
  addLayer: (kind: LayerKind, x?: number, y?: number, extra?: Partial<Layer>) => string;
  deleteLayer: (layerId: string) => void;
  duplicateLayer: (layerId: string) => void;
  moveLayer: (layerId: string, toIndex: number) => void;
  addEffect: (layerId: string, type: string) => void;
  updateEffect: (layerId: string, fxId: string, patch: Partial<Effect>, coalesce?: string) => void;
  removeEffect: (layerId: string, fxId: string) => void;
  moveEffect: (layerId: string, fxId: string, dir: -1 | 1) => void;
  addFont: (font: ProjectFont) => void;
  addMask: (layerId: string, bounds: { x: number; y: number; w: number; h: number }) => void;
  applyPreset: (layerId: string, fn: (l: Layer, sc: Scene, t: number) => void) => void;
  updateScene: (patch: Partial<Scene>, coalesce?: string) => void;
  addScene: () => void;
  deleteScene: (id: string) => void;
  loadProject: (p: Project, path: string | null) => void;
  addRundownItem: (sceneId: string) => void;
  updateRundownItem: (id: string, patch: Partial<RundownItem>, coalesce?: string) => void;
  deleteRundownItem: (id: string) => void;
  moveRundownItem: (id: string, toIndex: number) => void;
}

export function currentScene(s: Pick<State, 'project' | 'sceneId'>): Scene {
  return s.project.scenes.find((x) => x.id === s.sceneId) ?? s.project.scenes[0];
}

function findLayer(p: Project, sceneId: string, layerId: string): Layer | undefined {
  return p.scenes.find((s) => s.id === sceneId)?.layers.find((l) => l.id === layerId);
}

const initial = demoProject();

export const useStore = create<State>((set, get) => ({
  project: initial,
  past: [],
  future: [],
  lastCoalesce: null,
  filePath: null,
  dirty: false,

  mode: 'editor',
  tool: 'select',
  sceneId: initial.scenes[0].id,
  selectedLayerId: initial.scenes[0].layers[0].id,
  selectedKey: null,
  expanded: { [initial.scenes[0].layers[0].id]: true },
  time: 30,
  playing: false,
  loopPlayback: true,
  showSafe: true,
  showGrid: false,
  zoom: 'fit',
  status: 'Prêt',
  notice: null,
  exportOpen: false,

  mutate: (fn, coalesce) => {
    const s = get();
    const next = structuredClone(s.project);
    fn(next);
    const now = performance.now();
    const merge = coalesce && s.lastCoalesce && s.lastCoalesce.key === coalesce && now - s.lastCoalesce.at < 800;
    set({
      project: next,
      past: merge ? s.past : [...s.past.slice(-199), s.project],
      future: [],
      lastCoalesce: coalesce ? { key: coalesce, at: now } : null,
      dirty: true,
    });
  },
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({ project: prev, past: s.past.slice(0, -1), future: [s.project, ...s.future], lastCoalesce: null, status: 'Annuler' });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({ project: next, past: [...s.past, s.project], future: s.future.slice(1), lastCoalesce: null, status: 'Rétablir' });
  },
  setMode: (mode) => set({ mode, playing: false }),
  setTool: (tool) => set({ tool }),
  setScene: (id) => set({ sceneId: id, selectedLayerId: null, selectedKey: null, time: 0, playing: false }),
  select: (id) => set({ selectedLayerId: id }),
  selectKey: (k) => set({ selectedKey: k, selectedLayerId: k ? k.layerId : get().selectedLayerId }),
  toggleExpanded: (id) => set({ expanded: { ...get().expanded, [id]: !get().expanded[id] } }),
  setTime: (t) => {
    const sc = currentScene(get());
    set({ time: Math.max(0, Math.min(sc.duration, Math.round(t))) });
  },
  setPlaying: (playing) => set({ playing }),
  set: (partial) => set(partial),

  setPropValue: (layerId, name, v, coalesce) => {
    const { sceneId, time } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (!l) return;
      const pr = getProp(l, name);
      if (!pr) return;
      if (pr.keys.length === 0) {
        pr.value = v;
        return;
      }
      const existing = pr.keys.find((k) => k.t === time);
      if (existing) existing.v = v;
      else pr.keys.push({ id: uid('k'), t: time, v, ease: 'easeOut' });
    }, coalesce);
  },
  toggleKey: (layerId, name) => {
    const { sceneId, time } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (!l) return;
      const pr = getProp(l, name);
      if (!pr) return;
      const current = evalProp(pr, time);
      const existing = pr.keys.find((k) => k.t === time);
      if (existing) {
        pr.keys = pr.keys.filter((k) => k !== existing);
        if (pr.keys.length === 0) pr.value = current;
      } else {
        pr.keys.push({ id: uid('k'), t: time, v: current, ease: 'easeOut' });
      }
    });
  },
  moveKey: (k, t) => {
    const { sceneId } = get();
    const sc = currentScene(get());
    get().mutate((p) => {
      const l = findLayer(p, sceneId, k.layerId);
      const pr = l && getProp(l, k.prop);
      const key = pr?.keys.find((x) => x.id === k.keyId);
      if (!pr || !key) return;
      const nt = Math.max(0, Math.min(sc.duration, Math.round(t)));
      if (pr.keys.some((x) => x !== key && x.t === nt)) return;
      key.t = nt;
    }, `movekey:${k.keyId}`);
  },
  setKeyEase: (k, ease) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, k.layerId);
      const key = l && getProp(l, k.prop)?.keys.find((x) => x.id === k.keyId);
      if (key) key.ease = ease;
    });
  },
  deleteKey: (k) => {
    const { sceneId, time } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, k.layerId);
      const pr = l && getProp(l, k.prop);
      if (!pr) return;
      const v = evalProp(pr, time);
      pr.keys = pr.keys.filter((x) => x.id !== k.keyId);
      if (pr.keys.length === 0) pr.value = v;
    });
    set({ selectedKey: null });
  },
  updateLayer: (layerId, patch, coalesce) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      sc.layers = sc.layers.map((l) => (l.id === layerId ? ({ ...l, ...patch } as Layer) : l));
    }, coalesce);
  },
  addLayer: (kind, x = 760, y = 480, extra = {}) => {
    const { sceneId } = get();
    const id = uid('l');
    const sc = currentScene(get());
    const count = sc.layers.filter((l) => l.kind === kind).length + 1;
    const base = {
      id,
      visible: true,
      locked: false,
      editable: false,
      anchorX: 0,
      anchorY: 0,
    };
    let layer: Layer;
    if (kind === 'text') {
      layer = {
        ...base,
        kind: 'text',
        name: `Texte ${count}`,
        text: 'Nouveau texte',
        fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
        fontSize: 64,
        fontWeight: '700',
        color: '#ffffff',
        letterSpacing: 0,
        uppercase: false,
        props: defaultProps({ x: prop(x), y: prop(y) }),
      };
    } else if (kind === 'rect') {
      layer = {
        ...base,
        kind: 'rect',
        name: `Forme ${count}`,
        color: ACCENT,
        radius: 0,
        props: defaultProps({ x: prop(x), y: prop(y), width: prop(400), height: prop(120) }),
      };
    } else {
      layer = {
        ...base,
        kind: 'image',
        name: `Image ${count}`,
        src: '',
        naturalW: 400,
        naturalH: 400,
        props: defaultProps({ x: prop(x), y: prop(y), width: prop(400), height: prop(400) }),
      };
    }
    layer = { ...layer, ...extra, kind } as Layer;
    if (kind === 'video') layer.name = (extra as Partial<Layer>).name ?? `Vidéo ${count}`;
    if (kind === 'audio') layer.name = (extra as Partial<Layer>).name ?? `Son ${count}`;
    get().mutate((p) => {
      p.scenes.find((s) => s.id === sceneId)?.layers.unshift(layer);
    });
    set({ selectedLayerId: id, tool: 'select', status: `Calque « ${layer.name} » ajouté` });
    return id;
  },
  deleteLayer: (layerId) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      sc.layers = sc.layers.filter((l) => l.id !== layerId);
      for (const l of sc.layers) if (l.maskId === layerId) delete l.maskId;
    });
    set({ selectedLayerId: null, selectedKey: null });
  },
  duplicateLayer: (layerId) => {
    const { sceneId } = get();
    const id = uid('l');
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      const i = sc.layers.findIndex((l) => l.id === layerId);
      if (i < 0) return;
      const copy = structuredClone(sc.layers[i]);
      copy.id = id;
      copy.name = `${copy.name} copie`;
      for (const pr of Object.values(copy.props)) for (const k of pr.keys) k.id = uid('k');
      for (const fx of copy.effects ?? []) {
        fx.id = uid('fx');
        for (const pr of Object.values(fx.params)) for (const k of pr.keys) k.id = uid('k');
      }
      sc.layers.splice(i, 0, copy);
    });
    set({ selectedLayerId: id });
  },
  moveLayer: (layerId, toIndex) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      const i = sc.layers.findIndex((l) => l.id === layerId);
      if (i < 0) return;
      const [l] = sc.layers.splice(i, 1);
      sc.layers.splice(Math.max(0, Math.min(sc.layers.length, toIndex)), 0, l);
    });
  },
  addEffect: (layerId, type) => {
    const { sceneId } = get();
    const fx = newEffect(type);
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (l) l.effects = [...(l.effects ?? []), fx];
    });
    set({ expanded: { ...get().expanded, [layerId]: true } });
  },
  updateEffect: (layerId, fxId, patch, coalesce) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (l?.effects) l.effects = l.effects.map((e) => (e.id === fxId ? { ...e, ...patch } : e));
    }, coalesce);
  },
  removeEffect: (layerId, fxId) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (l?.effects) l.effects = l.effects.filter((e) => e.id !== fxId);
    });
    const k = get().selectedKey;
    if (k?.prop.startsWith(`fx:${fxId}:`)) set({ selectedKey: null });
  },
  moveEffect: (layerId, fxId, dir) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const l = findLayer(p, sceneId, layerId);
      if (!l?.effects) return;
      const i = l.effects.findIndex((e) => e.id === fxId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= l.effects.length) return;
      [l.effects[i], l.effects[j]] = [l.effects[j], l.effects[i]];
    });
  },
  addFont: (font) => {
    get().mutate((p) => {
      p.fonts = [...(p.fonts ?? []).filter((f) => f.family !== font.family), font];
    });
    set({ status: `Police « ${font.family} » ajoutée au projet` });
  },
  addMask: (layerId, b) => {
    const { sceneId } = get();
    const id = uid('l');
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      const i = sc.layers.findIndex((l) => l.id === layerId);
      if (i < 0) return;
      const target = sc.layers[i];
      const mask: Layer = {
        id,
        kind: 'rect',
        name: `Masque · ${target.name}`,
        visible: true,
        locked: false,
        editable: false,
        anchorX: 0,
        anchorY: 0,
        color: '#7fd0ff',
        radius: 0,
        props: defaultProps({ x: prop(Math.round(b.x)), y: prop(Math.round(b.y)), width: prop(Math.round(b.w)), height: prop(Math.round(b.h)) }),
      };
      target.maskId = id;
      sc.layers.splice(i, 0, mask);
    });
    set({ selectedLayerId: id, tool: 'select', status: 'Masque créé : anime sa largeur ou sa position pour révéler le calque' });
  },
  applyPreset: (layerId, fn) => {
    const { sceneId, time } = get();
    get().mutate((p) => {
      const sc = p.scenes.find((s) => s.id === sceneId);
      const l = sc?.layers.find((x) => x.id === layerId);
      if (sc && l) fn(l, sc, time);
    });
    set({ expanded: { ...get().expanded, [layerId]: true } });
  },
  updateScene: (patch, coalesce) => {
    const { sceneId } = get();
    get().mutate((p) => {
      const i = p.scenes.findIndex((s) => s.id === sceneId);
      if (i >= 0) p.scenes[i] = { ...p.scenes[i], ...patch };
    }, coalesce);
  },
  addScene: () => {
    const sc = emptyScene(`Synthé ${get().project.scenes.length + 1}`);
    get().mutate((p) => {
      p.scenes.push(sc);
    });
    get().setScene(sc.id);
  },
  deleteScene: (id) => {
    if (get().project.scenes.length <= 1) return;
    get().mutate((p) => {
      p.scenes = p.scenes.filter((s) => s.id !== id);
      p.rundown = p.rundown.filter((r) => r.sceneId !== id);
    });
    get().setScene(get().project.scenes[0].id);
  },
  loadProject: (project, path) => {
    for (const sc of project.scenes) for (const l of sc.layers) ensureProps(l);
    set({
      project,
      past: [],
      future: [],
      filePath: path,
      dirty: false,
      sceneId: project.scenes[0]?.id ?? '',
      selectedLayerId: null,
      selectedKey: null,
      time: 0,
      playing: false,
      status: 'Projet ouvert',
    });
  },
  addRundownItem: (sceneId) => {
    const sc = get().project.scenes.find((s) => s.id === sceneId);
    if (!sc) return;
    const fields: Record<string, string> = {};
    for (const l of sc.layers) if (l.editable && l.kind === 'text') fields[l.id] = l.text;
    get().mutate((p) => {
      p.rundown.push({ id: uid('r'), sceneId, label: sc.name, channel: 1, fields });
    });
  },
  updateRundownItem: (id, patch, coalesce) => {
    get().mutate((p) => {
      p.rundown = p.rundown.map((r) => (r.id === id ? { ...r, ...patch } : r));
    }, coalesce);
  },
  deleteRundownItem: (id) => {
    get().mutate((p) => {
      p.rundown = p.rundown.filter((r) => r.id !== id);
    });
  },
  moveRundownItem: (id, toIndex) => {
    get().mutate((p) => {
      const i = p.rundown.findIndex((r) => r.id === id);
      if (i < 0) return;
      const [r] = p.rundown.splice(i, 1);
      p.rundown.splice(Math.max(0, Math.min(p.rundown.length, toIndex)), 0, r);
    });
  },
}));
