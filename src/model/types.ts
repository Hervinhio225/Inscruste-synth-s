// Modèle de données d'Incruste : un projet contient des synthés (scènes),
// chaque synthé contient des calques dont les propriétés sont animables.

export type EaseName =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'back'
  | 'elastic'
  | 'bounce'
  | 'hold';

export interface Keyframe {
  id: string;
  /** Temps en images (frames). */
  t: number;
  v: number;
  /** Courbe utilisée pour aller de cette image clé à la suivante. */
  ease: EaseName;
}

/** Une propriété numérique : valeur fixe, ou images clés si la liste n'est pas vide. */
export interface AnimProp {
  value: number;
  keys: Keyframe[];
}

export const ANIM_PROPS = ['x', 'y', 'scale', 'rotation', 'opacity', 'width', 'height', 'blur'] as const;
export type AnimPropName = (typeof ANIM_PROPS)[number];

export const PROP_LABELS: Record<AnimPropName, string> = {
  x: 'Position X',
  y: 'Position Y',
  scale: 'Échelle',
  rotation: 'Rotation',
  opacity: 'Opacité',
  width: 'Largeur',
  height: 'Hauteur',
  blur: 'Flou',
};

export type LayerKind = 'text' | 'rect' | 'image';

export interface LayerBase {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  /** Champ modifiable depuis le formulaire du direct (Séquence). */
  editable: boolean;
  fieldName?: string;
  props: Record<AnimPropName, AnimProp>;
  /** Point d'ancrage relatif (0..1) dans la boîte du calque. */
  anchorX: number;
  anchorY: number;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700' | '800' | '900';
  color: string;
  letterSpacing: number;
  uppercase: boolean;
}

export interface RectLayer extends LayerBase {
  kind: 'rect';
  color: string;
  color2?: string;
  radius: number;
}

export interface ImageLayer extends LayerBase {
  kind: 'image';
  src: string;
  naturalW: number;
  naturalH: number;
}

export type Layer = TextLayer | RectLayer | ImageLayer;

export interface Scene {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  /** Durée totale en images. */
  duration: number;
  /** Fin de la phase Entrée (début de la Boucle). */
  inEnd: number;
  /** Début de la phase Sortie (fin de la Boucle). */
  outStart: number;
  /** Ordre d'affichage : le premier est dessiné en haut (comme une pile de calques). */
  layers: Layer[];
}

export interface RundownItem {
  id: string;
  sceneId: string;
  label: string;
  /** Couche de sortie : plusieurs synthés peuvent être à l'antenne sur des couches différentes. */
  channel: number;
  /** Valeurs des champs modifiables, indexées par id de calque. */
  fields: Record<string, string>;
}

export interface Project {
  version: 1;
  name: string;
  scenes: Scene[];
  rundown: RundownItem[];
}
