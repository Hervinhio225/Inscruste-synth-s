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

export const ANIM_PROPS = ['x', 'y', 'scale', 'rotation', 'opacity', 'width', 'height', 'blur', 'volume'] as const;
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
  volume: 'Volume',
};

export type LayerKind = 'text' | 'rect' | 'image' | 'video' | 'audio';

/** Effet appliqué à un calque ; ses paramètres numériques sont animables. */
export interface Effect {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, AnimProp>;
  colors: Record<string, string>;
}

/**
 * Chemin d'une propriété animable : 'x', 'opacity'… ou 'fx:<idEffet>:<paramètre>'.
 */
export type PropPath = string;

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
  /** Pile d'effets, appliqués dans l'ordre. */
  effects?: Effect[];
  /** Calque utilisé comme masque : seule la partie couverte par ce calque reste visible. */
  maskId?: string;
  maskInvert?: boolean;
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
  align?: 'left' | 'center' | 'right';
  /** Largeur maximale : au-delà, le texte rétrécit pour tenir (0 = pas de limite). */
  maxWidth?: number;
  lineHeight?: number;
}

export interface RectLayer extends LayerBase {
  kind: 'rect';
  shape?: 'rect' | 'ellipse';
  color: string;
  fill?: 'solid' | 'linear';
  color2?: string;
  gradAngle?: number;
  radius: number;
  strokeWidth?: number;
  strokeColor?: string;
}

export interface ImageLayer extends LayerBase {
  kind: 'image';
  src: string;
  naturalW: number;
  naturalH: number;
}

/** Vidéo ou son : un fichier qui se lit à partir d'une image donnée de la ligne de temps. */
export interface MediaFields {
  /** Chemin du fichier sur l'ordinateur (application de bureau). */
  mediaPath?: string;
  /** Adresse utilisable directement (version navigateur : blob:, ou http:). */
  src?: string;
  fileName: string;
  /** Image de la ligne de temps où la lecture commence. */
  startFrame: number;
  /** Durée du fichier en secondes (lue à l'import). */
  mediaDuration: number;
  loop: boolean;
}

export interface VideoLayer extends LayerBase, MediaFields {
  kind: 'video';
  naturalW: number;
  naturalH: number;
  /** Le son de la vidéo est coupé. */
  muted: boolean;
}

export interface AudioLayer extends LayerBase, MediaFields {
  kind: 'audio';
}

export type MediaLayer = VideoLayer | AudioLayer;

export type Layer = TextLayer | RectLayer | ImageLayer | VideoLayer | AudioLayer;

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

/** Police importée dans le projet : elle voyage avec le paquet .incruste. */
export interface ProjectFont {
  id: string;
  /** Nom de famille utilisé par les calques texte. */
  family: string;
  fileName: string;
  /** Fichier sur le disque (application de bureau). */
  mediaPath?: string;
  /** Données de la police (version navigateur). */
  src?: string;
}

// ---- Logique visuelle ----
export interface LogicNode {
  id: string;
  type: string;
  x: number;
  y: number;
  /** Titre choisi par l'utilisateur (sinon le nom du type). */
  title?: string;
  params: Record<string, unknown>;
}

export interface LogicWire {
  id: string;
  from: { node: string; port: string };
  to: { node: string; port: string };
}

export interface LogicGraph {
  id: string;
  name: string;
  enabled: boolean;
  nodes: LogicNode[];
  wires: LogicWire[];
}

/** Variable globale : utilisable dans les textes avec {{nom}}. */
export interface LogicVariable {
  id: string;
  name: string;
  value: string;
}

/** Macro : groupe de nœuds enregistré, réutilisable dans n'importe quel graphe. */
export interface LogicMacro {
  id: string;
  name: string;
  nodes: LogicNode[];
  wires: LogicWire[];
}

export interface Project {
  version: 1;
  name: string;
  scenes: Scene[];
  rundown: RundownItem[];
  fonts?: ProjectFont[];
  logic?: LogicGraph[];
  variables?: LogicVariable[];
  macros?: LogicMacro[];
}
