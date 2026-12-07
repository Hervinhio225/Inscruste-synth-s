import type { AnimProp, AnimPropName, EaseName, Keyframe, Layer, PropPath } from './types';
import { ANIM_PROPS } from './types';

export const EASES: { name: EaseName; label: string }[] = [
  { name: 'linear', label: 'Linéaire' },
  { name: 'easeIn', label: 'Accélération' },
  { name: 'easeOut', label: 'Décélération' },
  { name: 'easeInOut', label: 'Douce' },
  { name: 'back', label: 'Dépassement' },
  { name: 'elastic', label: 'Élastique' },
  { name: 'bounce', label: 'Rebond' },
  { name: 'hold', label: 'Maintien' },
];

function bounceOut(x: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

export function applyEase(ease: EaseName, x: number): number {
  switch (ease) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'elastic': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case 'bounce':
      return bounceOut(x);
    case 'hold':
      return 0;
  }
}

export function sortedKeys(p: AnimProp): Keyframe[] {
  return [...p.keys].sort((a, b) => a.t - b.t);
}

export function evalProp(p: AnimProp, t: number): number {
  if (p.keys.length === 0) return p.value;
  const keys = sortedKeys(p);
  if (t <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t || 1;
      const k = applyEase(a.ease, (t - a.t) / span);
      return a.v + (b.v - a.v) * k;
    }
  }
  return last.v;
}

export type Evaluated = Record<AnimPropName, number>;

const DEFAULTS: Record<AnimPropName, number> = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, width: 400, height: 120, blur: 0, volume: 100 };

export function evalLayer(layer: Layer, t: number): Evaluated {
  const out = {} as Evaluated;
  // Les projets plus anciens n'ont pas toutes les propriétés : valeur par défaut.
  for (const name of ANIM_PROPS) out[name] = layer.props[name] ? evalProp(layer.props[name], t) : DEFAULTS[name];
  return out;
}

/** Complète les propriétés manquantes d'un calque (projets enregistrés avec une version plus ancienne). */
export function ensureProps(layer: Layer) {
  for (const name of ANIM_PROPS) if (!layer.props[name]) layer.props[name] = { value: DEFAULTS[name], keys: [] };
}

let counter = 0;
export function uid(prefix = 'id'): string {
  counter++;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function prop(value: number, keys: [number, number, EaseName?][] = []): AnimProp {
  return {
    value,
    keys: keys.map(([t, v, ease]) => ({ id: uid('k'), t, v, ease: ease ?? 'easeOut' })),
  };
}

export function defaultProps(over: Partial<Record<AnimPropName, AnimProp>> = {}): Record<AnimPropName, AnimProp> {
  return {
    x: prop(0),
    y: prop(0),
    scale: prop(100),
    rotation: prop(0),
    opacity: prop(100),
    width: prop(400),
    height: prop(120),
    blur: prop(0),
    volume: prop(100),
    ...over,
  };
}

/** Formate un temps en images sous la forme SS:II (secondes:images). */
export function formatTime(frame: number, fps: number): string {
  const f = Math.max(0, Math.round(frame));
  const s = Math.floor(f / fps);
  const rest = f % fps;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** Retrouve une propriété animable d'un calque à partir de son chemin. */
export function getProp(layer: Layer, path: PropPath): AnimProp | undefined {
  if (path.startsWith('fx:')) {
    const [, id, key] = path.split(':');
    return layer.effects?.find((e) => e.id === id)?.params[key];
  }
  return layer.props[path as AnimPropName] ?? undefined;
}

/** Toutes les propriétés animables d'un calque (transformations puis effets). */
export function allProps(layer: Layer): AnimProp[] {
  const out: AnimProp[] = Object.values(layer.props);
  for (const fx of layer.effects ?? []) out.push(...Object.values(fx.params));
  return out;
}
