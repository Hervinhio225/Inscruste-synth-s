import { create } from 'zustand';
import type { RundownItem, Scene } from '../model/types';

export type Phase = 'in' | 'loop' | 'out';

export interface LiveInstance {
  key: string;
  itemId: string;
  sceneId: string;
  channel: number;
  fields: Record<string, string>;
  phase: Phase;
  t: number;
  /** Secondes écoulées depuis la prise d'antenne : horloge des vidéos et des sons. */
  elapsed: number;
}

interface PlayoutState {
  cuedId: string | null;
  live: LiveInstance[];
  cue: (id: string | null) => void;
  take: (item: RundownItem, scene: Scene) => void;
  takeOut: (itemId: string) => void;
  clearAll: () => void;
  updateFields: (itemId: string, fields: Record<string, string>) => void;
  tick: (dt: number, scenes: Scene[]) => void;
}

let n = 0;

/** Moteur de diffusion : fait avancer chaque synthé à l'antenne dans ses phases Entrée → Boucle → Sortie. */
export const usePlayout = create<PlayoutState>((set, get) => ({
  cuedId: null,
  live: [],
  cue: (id) => set({ cuedId: id }),
  take: (item, scene) => {
    // Un seul synthé par couche : l'ancien sort quand le nouveau entre.
    const live = get().live.map((l) => (l.channel === item.channel && l.phase !== 'out' ? { ...l, phase: 'out' as Phase, t: -1 } : l));
    live.push({ key: `live${++n}`, itemId: item.id, sceneId: scene.id, channel: item.channel, fields: { ...item.fields }, phase: 'in', t: 0, elapsed: 0 });
    set({ live });
  },
  takeOut: (itemId) =>
    set({
      live: get().live.map((l) => (l.itemId === itemId && l.phase !== 'out' ? { ...l, phase: 'out', t: -1 } : l)),
    }),
  clearAll: () => set({ live: get().live.map((l) => (l.phase !== 'out' ? { ...l, phase: 'out', t: -1 } : l)) }),
  updateFields: (itemId, fields) => set({ live: get().live.map((l) => (l.itemId === itemId ? { ...l, fields: { ...fields } } : l)) }),
  tick: (dt, scenes) => {
    const cur = get().live;
    if (cur.length === 0) return;
    const next: LiveInstance[] = [];
    for (const inst of cur) {
      const sc = scenes.find((s) => s.id === inst.sceneId);
      if (!sc) continue;
      const step = dt * sc.fps;
      let { t, phase } = inst;
      if (phase === 'out' && t < sc.outStart) t = sc.outStart; // la sortie démarre toujours au repère de sortie
      else t += step;
      if (phase === 'in' && t >= sc.inEnd) phase = 'loop';
      if (phase === 'loop') {
        const len = sc.outStart - sc.inEnd;
        t = len > 0 ? sc.inEnd + ((t - sc.inEnd) % len) : sc.inEnd;
      }
      if (phase === 'out' && t >= sc.duration) continue; // terminé : retiré de l'antenne
      next.push({ ...inst, t, phase, elapsed: inst.elapsed + dt });
    }
    set({ live: next });
  },
}));
