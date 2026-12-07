// Bibliothèque d'effets, rangés par univers. Chaque paramètre numérique est animable
// par images clés ; les couleurs sont fixes.
import { prop, uid } from './anim';
import type { Effect } from './types';

export type Universe = 'Lumière' | 'Ombre et relief' | 'Couleur' | 'Flou' | 'Stylisé';

export interface ParamDef {
  key: string;
  label: string;
  def: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  decimals?: number;
}

export interface EffectDef {
  type: string;
  label: string;
  universe: Universe;
  params: ParamDef[];
  colors: { key: string; label: string; def: string }[];
  description: string;
}

export const UNIVERSES: Universe[] = ['Lumière', 'Ombre et relief', 'Couleur', 'Flou', 'Stylisé'];

export const EFFECTS: EffectDef[] = [
  {
    type: 'glow',
    label: 'Lueur',
    universe: 'Lumière',
    description: 'Halo lumineux autour du calque',
    params: [
      { key: 'distance', label: 'Portée', def: 16, min: 1, max: 60, suffix: 'px' },
      { key: 'outer', label: 'Intensité ext.', def: 3, min: 0, max: 20, step: 0.05, decimals: 1 },
      { key: 'inner', label: 'Intensité int.', def: 0, min: 0, max: 20, step: 0.05, decimals: 1 },
      { key: 'alpha', label: 'Opacité', def: 100, min: 0, max: 100, step: 0.5, suffix: '%' },
    ],
    colors: [{ key: 'color', label: 'Couleur', def: '#ff6a3d' }],
  },
  {
    type: 'sweep',
    label: 'Balayage de lumière',
    universe: 'Lumière',
    description: 'Reflet qui traverse le calque (anime la position)',
    params: [
      { key: 'pos', label: 'Position', def: 0, min: -20, max: 120, step: 0.5, suffix: '%' },
      { key: 'width', label: 'Largeur', def: 18, min: 1, max: 80, suffix: '%' },
      { key: 'angle', label: 'Angle', def: 20, min: -80, max: 80, suffix: '°' },
      { key: 'alpha', label: 'Intensité', def: 60, min: 0, max: 100, step: 0.5, suffix: '%' },
    ],
    colors: [{ key: 'color', label: 'Couleur', def: '#ffffff' }],
  },
  {
    type: 'shadow',
    label: 'Ombre portée',
    universe: 'Ombre et relief',
    description: 'Ombre décalée sous le calque',
    params: [
      { key: 'angle', label: 'Angle', def: 45, min: -180, max: 180, suffix: '°' },
      { key: 'distance', label: 'Distance', def: 8, min: 0, max: 100, suffix: 'px' },
      { key: 'blur', label: 'Flou', def: 6, min: 0, max: 40, step: 0.2, decimals: 1, suffix: 'px' },
      { key: 'alpha', label: 'Opacité', def: 60, min: 0, max: 100, step: 0.5, suffix: '%' },
    ],
    colors: [{ key: 'color', label: 'Couleur', def: '#000000' }],
  },
  {
    type: 'outline',
    label: 'Contour',
    universe: 'Ombre et relief',
    description: 'Trait autour de la silhouette',
    params: [
      { key: 'thickness', label: 'Épaisseur', def: 3, min: 0, max: 20, step: 0.1, decimals: 1, suffix: 'px' },
      { key: 'alpha', label: 'Opacité', def: 100, min: 0, max: 100, step: 0.5, suffix: '%' },
    ],
    colors: [{ key: 'color', label: 'Couleur', def: '#ffffff' }],
  },
  {
    type: 'bevel',
    label: 'Biseau',
    universe: 'Ombre et relief',
    description: 'Relief éclairé sur les bords',
    params: [
      { key: 'thickness', label: 'Épaisseur', def: 3, min: 0, max: 20, step: 0.1, decimals: 1, suffix: 'px' },
      { key: 'angle', label: 'Lumière', def: 45, min: -180, max: 180, suffix: '°' },
      { key: 'light', label: 'Clair', def: 70, min: 0, max: 100, suffix: '%' },
      { key: 'shade', label: 'Sombre', def: 70, min: 0, max: 100, suffix: '%' },
    ],
    colors: [],
  },
  {
    type: 'adjust',
    label: 'Luminosité / contraste',
    universe: 'Couleur',
    description: 'Luminosité, contraste, saturation',
    params: [
      { key: 'brightness', label: 'Luminosité', def: 100, min: 0, max: 300, suffix: '%' },
      { key: 'contrast', label: 'Contraste', def: 100, min: 0, max: 300, suffix: '%' },
      { key: 'saturation', label: 'Saturation', def: 100, min: 0, max: 300, suffix: '%' },
    ],
    colors: [],
  },
  {
    type: 'tint',
    label: 'Teinte',
    universe: 'Couleur',
    description: 'Recolore tout le calque',
    params: [{ key: 'alpha', label: 'Force', def: 100, min: 0, max: 100, step: 0.5, suffix: '%' }],
    colors: [{ key: 'color', label: 'Couleur', def: '#ff6a3d' }],
  },
  {
    type: 'motionblur',
    label: 'Flou de mouvement',
    universe: 'Flou',
    description: 'Traînée dans une direction',
    params: [
      { key: 'amount', label: 'Quantité', def: 20, min: 0, max: 120, suffix: 'px' },
      { key: 'angle', label: 'Angle', def: 0, min: -180, max: 180, suffix: '°' },
    ],
    colors: [],
  },
  {
    type: 'glitch',
    label: 'Glitch',
    universe: 'Stylisé',
    description: 'Tranches décalées qui sautent',
    params: [
      { key: 'amount', label: 'Décalage', def: 30, min: 0, max: 200, suffix: 'px' },
      { key: 'slices', label: 'Tranches', def: 8, min: 2, max: 40 },
      { key: 'speed', label: 'Vitesse', def: 12, min: 0, max: 50, suffix: '/s' },
    ],
    colors: [],
  },
  {
    type: 'rgbsplit',
    label: 'Séparation RVB',
    universe: 'Stylisé',
    description: 'Canaux rouge et bleu décalés',
    params: [{ key: 'amount', label: 'Décalage', def: 4, min: 0, max: 40, step: 0.2, decimals: 1, suffix: 'px' }],
    colors: [],
  },
];

export function effectDef(type: string): EffectDef | undefined {
  return EFFECTS.find((e) => e.type === type);
}

export function newEffect(type: string): Effect {
  const def = effectDef(type)!;
  const params: Effect['params'] = {};
  for (const p of def.params) params[p.key] = prop(p.def);
  const colors: Record<string, string> = {};
  for (const c of def.colors) colors[c.key] = c.def;
  return { id: uid('fx'), type, enabled: true, params, colors };
}
