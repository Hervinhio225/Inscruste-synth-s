// Préréglages d'animation : appliqués d'un clic ou par glisser-déposer sur un calque.
// Chacun pose des images clés d'entrée à l'instant courant et de sortie au repère de sortie.
import { evalProp, uid } from './anim';
import { newEffect } from './effects';
import type { AnimProp, EaseName, Layer, Scene } from './types';

export interface Preset {
  id: string;
  label: string;
  group: 'Entrée et sortie' | 'Effets animés';
  description: string;
  apply: (l: Layer, sc: Scene, t: number) => void;
}

const IN = 16;
const OUT = 12;

/** Remplace les images clés d'une propriété sur un intervalle. */
function keys(p: AnimProp, from: number, to: number, list: [number, number, EaseName][]) {
  const base = p.keys.length ? null : p.value;
  p.keys = p.keys.filter((k) => k.t < from || k.t > to);
  if (base != null && p.keys.length === 0) p.value = base;
  for (const [t, v, ease] of list) p.keys.push({ id: uid('k'), t: Math.round(t), v, ease });
}

/**
 * Entrée de `from` vers la valeur posée, puis sortie vers `to` (par défaut la même que l'entrée).
 * L'entrée part de la tête de lecture si elle est dans la phase Entrée, sinon du début du synthé.
 */
function inOut(l: Layer, sc: Scene, t: number, name: keyof Layer['props'], from: (v: number) => number, easeIn: EaseName = 'easeOut', to?: (v: number) => number) {
  const p = l.props[name];
  const t0 = t < sc.inEnd ? t : 0;
  const t1 = Math.min(sc.duration, t0 + IN);
  const settle = Math.max(t1, sc.inEnd);
  const v = evalProp(p, settle);
  const vs = evalProp(p, sc.outStart);
  const o0 = sc.outStart;
  const o1 = Math.min(sc.duration, sc.outStart + OUT);
  keys(p, t0, settle, [
    [t0, from(v), easeIn],
    [t1, v, 'easeOut'],
  ]);
  if (o1 > o0 && o0 > t1)
    keys(p, o0, sc.duration, [
      [o0, vs, 'easeIn'],
      [o1, (to ?? from)(vs), 'easeIn'],
    ]);
}

function centerAnchor(l: Layer) {
  l.anchorX = 0.5;
  l.anchorY = 0.5;
}

export const PRESETS: Preset[] = [
  {
    id: 'fade',
    label: 'Fondu',
    group: 'Entrée et sortie',
    description: 'Apparaît et disparaît en douceur',
    apply: (l, sc, t) => inOut(l, sc, t, 'opacity', () => 0, 'easeInOut'),
  },
  {
    id: 'slide-left',
    label: 'Glisser depuis la gauche',
    group: 'Entrée et sortie',
    description: 'Arrive de la gauche avec un fondu',
    apply: (l, sc, t) => {
      inOut(l, sc, t, 'x', (v) => v - 160, 'easeOut', (v) => v - 80);
      inOut(l, sc, t, 'opacity', () => 0);
    },
  },
  {
    id: 'slide-up',
    label: 'Monter depuis le bas',
    group: 'Entrée et sortie',
    description: 'Monte de 80 px avec un fondu',
    apply: (l, sc, t) => {
      inOut(l, sc, t, 'y', (v) => v + 80, 'easeOut', (v) => v + 40);
      inOut(l, sc, t, 'opacity', () => 0);
    },
  },
  {
    id: 'zoom-pop',
    label: 'Zoom rebond',
    group: 'Entrée et sortie',
    description: 'Grandit avec un léger dépassement',
    apply: (l, sc, t) => {
      centerAnchor(l);
      inOut(l, sc, t, 'scale', () => 0, 'back');
      inOut(l, sc, t, 'opacity', () => 0, 'easeOut', (v) => v);
    },
  },
  {
    id: 'wipe',
    label: 'Volet',
    group: 'Entrée et sortie',
    description: 'La forme se déroule de gauche à droite',
    apply: (l, sc, t) => {
      if (l.kind === 'text') {
        inOut(l, sc, t, 'opacity', () => 0);
        return;
      }
      inOut(l, sc, t, 'width', () => 0, 'easeInOut');
    },
  },
  {
    id: 'blur-in',
    label: 'Mise au point',
    group: 'Entrée et sortie',
    description: 'Sort du flou en apparaissant',
    apply: (l, sc, t) => {
      inOut(l, sc, t, 'blur', () => 24, 'easeOut');
      inOut(l, sc, t, 'opacity', () => 0);
    },
  },
  {
    id: 'spin',
    label: 'Rotation',
    group: 'Entrée et sortie',
    description: 'Pivote en arrivant',
    apply: (l, sc, t) => {
      centerAnchor(l);
      inOut(l, sc, t, 'rotation', () => -90, 'back', () => 90);
      inOut(l, sc, t, 'opacity', () => 0);
    },
  },
  {
    id: 'sweep-loop',
    label: 'Reflet pendant la boucle',
    group: 'Effets animés',
    description: 'Un balayage de lumière traverse le calque',
    apply: (l, sc) => {
      const fx = newEffect('sweep');
      const a = sc.inEnd;
      const b = Math.max(a + 10, Math.min(sc.outStart, a + 40));
      fx.params.pos.keys = [
        { id: uid('k'), t: a, v: -20, ease: 'easeInOut' },
        { id: uid('k'), t: b, v: 120, ease: 'easeInOut' },
      ];
      l.effects = [...(l.effects ?? []), fx];
    },
  },
  {
    id: 'glitch-in',
    label: 'Glitch d’entrée',
    group: 'Effets animés',
    description: 'Arrive en tressautant puis se stabilise',
    apply: (l, sc, t) => {
      const fx = newEffect('glitch');
      const t0 = t < sc.inEnd ? t : 0;
      fx.params.amount.keys = [
        { id: uid('k'), t: t0, v: 80, ease: 'easeOut' },
        { id: uid('k'), t: Math.min(sc.duration, t0 + 14), v: 0, ease: 'linear' },
      ];
      l.effects = [...(l.effects ?? []), fx];
    },
  },
  {
    id: 'glow-pulse',
    label: 'Lueur qui pulse',
    group: 'Effets animés',
    description: 'La lueur respire pendant la boucle',
    apply: (l, sc) => {
      const fx = newEffect('glow');
      const a = sc.inEnd;
      const span = sc.outStart - a;
      const n = Math.max(1, Math.floor(span / 25));
      fx.params.outer.keys = [];
      for (let i = 0; i <= n * 2; i++)
        fx.params.outer.keys.push({ id: uid('k'), t: Math.round(a + (i * span) / (n * 2)), v: i % 2 ? 6 : 1, ease: 'easeInOut' });
      l.effects = [...(l.effects ?? []), fx];
    },
  },
];
