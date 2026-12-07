// Catalogue des nœuds de la logique visuelle : ports, réglages et résumé affiché sur le nœud.
// Le comportement de chaque nœud est dans engine.ts.

export type Family = 'trigger' | 'data' | 'condition' | 'transform' | 'flow' | 'action';

export const FAMILIES: { id: Family; label: string; color: string }[] = [
  { id: 'trigger', label: 'Déclencheurs', color: '#2fd27c' },
  { id: 'data', label: 'Données', color: '#3f8cff' },
  { id: 'condition', label: 'Conditions', color: '#8f6bff' },
  { id: 'transform', label: 'Transformations', color: '#29c3c9' },
  { id: 'flow', label: 'Files et minuteries', color: '#f3a530' },
  { id: 'action', label: 'Actions', color: '#ff6a3d' },
];

export interface PortDef {
  id: string;
  label: string;
}

export type ParamType = 'text' | 'textarea' | 'number' | 'select' | 'bool' | 'item' | 'variable' | 'key' | 'mapping' | 'file';

export interface NodeParam {
  key: string;
  label: string;
  type: ParamType;
  default: unknown;
  options?: [string, string][];
  hint?: string;
  min?: number;
  step?: number;
  /** Affiché seulement si la condition est vraie. */
  when?: (p: Record<string, unknown>) => boolean;
}

export interface NodeDef {
  type: string;
  family: Family;
  label: string;
  description: string;
  inputs: PortDef[];
  outputs: PortDef[];
  params: NodeParam[];
  /** Courte description des réglages, affichée sur le nœud. */
  summary?: (p: Record<string, unknown>) => string;
  /** Connecteur externe : interrupteur Réel / Simulation. */
  connector?: boolean;
}

const IN: PortDef = { id: 'in', label: 'Entrée' };
const OUT: PortDef = { id: 'out', label: 'Sortie' };
const GO: PortDef = { id: 'go', label: 'Déclencher' };

const SOCIAL_PARAMS: NodeParam[] = [
  {
    key: 'mode',
    label: 'Mode',
    type: 'select',
    default: 'sim',
    options: [
      ['sim', 'Simulation (fausses données)'],
      ['real', 'Réel (Page Facebook)'],
    ],
  },
  {
    key: 'rate',
    label: 'Rythme',
    type: 'select',
    default: 'normal',
    options: [
      ['calm', 'Calme (≈ 1 toutes les 6 s)'],
      ['normal', 'Normal (≈ 1 toutes les 2 s)'],
      ['flood', 'Avalanche (≈ 4 par seconde)'],
    ],
    when: (p) => p.mode !== 'real',
  },
  { key: 'edge', label: 'Cas limites', type: 'bool', default: true, hint: 'Textes très longs, langues variées, injures à filtrer', when: (p) => p.mode !== 'real' },
  { key: 'liveId', label: 'ID du direct', type: 'text', default: '', hint: 'Vide = le direct en cours sur ta Page', when: (p) => p.mode === 'real' },
];

export const NODES: NodeDef[] = [
  // ---- Déclencheurs
  { type: 'start', family: 'trigger', label: 'Au démarrage', description: 'Envoie un signal quand la logique démarre.', inputs: [], outputs: [OUT], params: [] },
  {
    type: 'button',
    family: 'trigger',
    label: 'Bouton',
    description: 'Un bouton à cliquer sur le nœud, pratique pour tester.',
    inputs: [],
    outputs: [OUT],
    params: [{ key: 'value', label: 'Valeur envoyée', type: 'text', default: '' }],
  },
  {
    type: 'timer',
    family: 'trigger',
    label: 'Minuterie',
    description: 'Envoie un signal à intervalle régulier (numéro du tour).',
    inputs: [],
    outputs: [OUT],
    params: [{ key: 'every', label: 'Toutes les (s)', type: 'number', default: 5, min: 0.1, step: 0.5 }],
    summary: (p) => `toutes les ${p.every} s`,
  },
  {
    type: 'clock',
    family: 'trigger',
    label: 'Horloge',
    description: "Envoie l'heure chaque seconde.",
    inputs: [],
    outputs: [OUT],
    params: [{ key: 'format', label: 'Format', type: 'select', default: 'HH:mm:ss', options: [['HH:mm:ss', '14:05:09'], ['HH:mm', '14:05'], ['HH h mm', '14 h 05']] }],
    summary: (p) => String(p.format),
  },
  {
    type: 'schedule',
    family: 'trigger',
    label: 'Heure programmée',
    description: 'Envoie un signal à une heure précise, chaque jour.',
    inputs: [],
    outputs: [OUT],
    params: [{ key: 'time', label: 'Heure (HH:MM)', type: 'text', default: '20:00' }],
    summary: (p) => `à ${p.time}`,
  },
  {
    type: 'key',
    family: 'trigger',
    label: 'Touche clavier',
    description: 'Envoie un signal quand une touche est pressée (hors champs de saisie).',
    inputs: [],
    outputs: [OUT],
    params: [{ key: 'key', label: 'Touche', type: 'key', default: 'F5' }],
    summary: (p) => `touche ${p.key}`,
  },
  {
    type: 'onAir',
    family: 'trigger',
    label: 'Synthé à l’antenne',
    description: "Envoie le libellé de l'élément quand il entre ou sort de l'antenne.",
    inputs: [],
    outputs: [
      { id: 'in', label: 'Entre' },
      { id: 'out', label: 'Sort' },
    ],
    params: [{ key: 'item', label: 'Élément', type: 'item', default: '' }],
  },
  {
    type: 'fbComments',
    family: 'trigger',
    label: 'Commentaires Facebook',
    description: "Chaque commentaire du direct de ta Page : auteur, texte, initiales, couleur d'avatar.",
    inputs: [],
    outputs: [OUT],
    params: SOCIAL_PARAMS,
    connector: true,
    summary: (p) => (p.mode === 'real' ? 'Réel' : `Simulation · ${{ calm: 'calme', normal: 'normal', flood: 'avalanche' }[String(p.rate)] ?? ''}`),
  },
  {
    type: 'fbReactions',
    family: 'trigger',
    label: 'Réactions Facebook',
    description: 'Les réactions du direct : type de la réaction et totaux par type.',
    inputs: [],
    outputs: [
      { id: 'out', label: 'Réaction' },
      { id: 'total', label: 'Total' },
    ],
    params: SOCIAL_PARAMS.filter((p) => p.key !== 'edge'),
    connector: true,
    summary: (p) => (p.mode === 'real' ? 'Réel' : 'Simulation'),
  },
  {
    type: 'file',
    family: 'trigger',
    label: 'Fichier surveillé',
    description: 'Lit un fichier CSV, JSON ou texte et le renvoie à chaque modification.',
    inputs: [],
    outputs: [OUT],
    params: [
      { key: 'path', label: 'Fichier', type: 'file', default: '' },
      {
        key: 'format',
        label: 'Format',
        type: 'select',
        default: 'auto',
        options: [
          ['auto', 'Selon l’extension'],
          ['csv', 'CSV (liste de lignes)'],
          ['json', 'JSON'],
          ['text', 'Texte brut'],
        ],
      },
      { key: 'every', label: 'Vérifier toutes les (s)', type: 'number', default: 2, min: 0.5, step: 0.5 },
    ],
    summary: (p) => String(p.path || 'aucun fichier').split(/[\\/]/).pop() ?? '',
  },

  // ---- Données
  {
    type: 'value',
    family: 'data',
    label: 'Valeur',
    description: 'Envoie une valeur fixe à chaque signal reçu.',
    inputs: [GO],
    outputs: [OUT],
    params: [{ key: 'value', label: 'Valeur', type: 'text', default: '' }],
    summary: (p) => `« ${p.value} »`,
  },
  {
    type: 'varGet',
    family: 'data',
    label: 'Lire une variable',
    description: 'Envoie la valeur de la variable à chaque signal, et à chaque changement.',
    inputs: [GO],
    outputs: [OUT],
    params: [{ key: 'name', label: 'Variable', type: 'variable', default: '' }],
    summary: (p) => `{{${p.name}}}`,
  },
  {
    type: 'varSet',
    family: 'data',
    label: 'Écrire une variable',
    description: 'Range la valeur reçue dans une variable (utilisable dans les textes avec {{nom}}).',
    inputs: [IN],
    outputs: [OUT],
    params: [
      { key: 'name', label: 'Variable', type: 'variable', default: '' },
      {
        key: 'op',
        label: 'Opération',
        type: 'select',
        default: 'set',
        options: [
          ['set', 'Remplacer par la valeur'],
          ['add', 'Ajouter la valeur (nombre)'],
          ['inc', 'Augmenter de 1'],
          ['append', 'Ajouter à la fin du texte'],
        ],
      },
    ],
    summary: (p) => `{{${p.name}}} ${{ set: '=', add: '+=', inc: '+1', append: '…' }[String(p.op)] ?? ''}`,
  },
  {
    type: 'field',
    family: 'data',
    label: 'Extraire un champ',
    description: 'Prend une partie d’une donnée : author, text, 0.nom, total.like…',
    inputs: [IN],
    outputs: [OUT],
    params: [{ key: 'path', label: 'Chemin', type: 'text', default: 'text' }],
    summary: (p) => `.${p.path}`,
  },
  {
    type: 'counter',
    family: 'data',
    label: 'Compteur',
    description: 'Compte les signaux reçus.',
    inputs: [
      { id: 'inc', label: '+1' },
      { id: 'reset', label: 'Remise à zéro' },
    ],
    outputs: [OUT],
    params: [{ key: 'start', label: 'Départ', type: 'number', default: 0 }],
  },

  // ---- Conditions
  {
    type: 'compare',
    family: 'condition',
    label: 'Si',
    description: 'Compare la valeur reçue et l’envoie sur Vrai ou Faux.',
    inputs: [IN],
    outputs: [
      { id: 'yes', label: 'Vrai' },
      { id: 'no', label: 'Faux' },
    ],
    params: [
      { key: 'path', label: 'Champ comparé', type: 'text', default: '', hint: 'Vide = la valeur entière' },
      {
        key: 'op',
        label: 'Condition',
        type: 'select',
        default: 'eq',
        options: [
          ['eq', 'est égal à'],
          ['ne', 'est différent de'],
          ['gt', 'est plus grand que'],
          ['lt', 'est plus petit que'],
          ['contains', 'contient'],
          ['starts', 'commence par'],
          ['empty', 'est vide'],
        ],
      },
      { key: 'operand', label: 'Valeur', type: 'text', default: '', when: (p) => p.op !== 'empty' },
    ],
    summary: (p) => {
      const ops: Record<string, string> = { eq: '=', ne: '≠', gt: '>', lt: '<', contains: 'contient', starts: 'commence par', empty: 'vide' };
      return `${p.path ? `${p.path} ` : ''}${ops[String(p.op)]}${p.op === 'empty' ? '' : ` ${p.operand}`}`;
    },
  },
  {
    type: 'keywords',
    family: 'condition',
    label: 'Filtre mots-clés',
    description: 'Trie les messages selon des mots (liste noire ou mots recherchés).',
    inputs: [IN],
    outputs: [
      { id: 'yes', label: 'Gardé' },
      { id: 'no', label: 'Rejeté' },
    ],
    params: [
      {
        key: 'mode',
        label: 'Garder si',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'ne contient aucun de ces mots'],
          ['any', 'contient un de ces mots'],
        ],
      },
      { key: 'words', label: 'Mots (séparés par des virgules)', type: 'textarea', default: '' },
      { key: 'path', label: 'Champ', type: 'text', default: 'text' },
    ],
    summary: (p) => `${p.mode === 'any' ? 'contient' : 'sans'} : ${String(p.words).slice(0, 28)}`,
  },
  {
    type: 'author',
    family: 'condition',
    label: 'Filtre auteur',
    description: 'Trie les commentaires selon leur auteur.',
    inputs: [IN],
    outputs: [
      { id: 'yes', label: 'Gardé' },
      { id: 'no', label: 'Rejeté' },
    ],
    params: [
      {
        key: 'mode',
        label: 'Garder',
        type: 'select',
        default: 'block',
        options: [
          ['block', 'tout le monde sauf ces auteurs'],
          ['only', 'seulement ces auteurs'],
        ],
      },
      { key: 'names', label: 'Auteurs (séparés par des virgules)', type: 'textarea', default: '' },
    ],
  },
  {
    type: 'gate',
    family: 'condition',
    label: 'Porte',
    description: 'Laisse passer les messages seulement quand elle est ouverte.',
    inputs: [
      IN,
      { id: 'open', label: 'Ouvrir' },
      { id: 'close', label: 'Fermer' },
    ],
    outputs: [OUT],
    params: [{ key: 'open', label: 'Ouverte au départ', type: 'bool', default: true }],
  },

  // ---- Transformations
  {
    type: 'text',
    family: 'transform',
    label: 'Texte',
    description: 'Modèle de texte, majuscules, tronquer, remplacer…',
    inputs: [IN],
    outputs: [OUT],
    params: [
      {
        key: 'op',
        label: 'Opération',
        type: 'select',
        default: 'template',
        options: [
          ['template', 'Modèle de texte'],
          ['upper', 'MAJUSCULES'],
          ['lower', 'minuscules'],
          ['capitalize', 'Première lettre en majuscule'],
          ['truncate', 'Tronquer'],
          ['replace', 'Remplacer'],
          ['trim', 'Enlever les espaces'],
        ],
      },
      { key: 'template', label: 'Modèle', type: 'textarea', default: '{author} : {text}', hint: '{champ} pour une partie de la donnée, {value} pour la valeur, {{variable}}', when: (p) => p.op === 'template' },
      { key: 'max', label: 'Longueur max', type: 'number', default: 80, min: 1, when: (p) => p.op === 'truncate' },
      { key: 'find', label: 'Chercher', type: 'text', default: '', when: (p) => p.op === 'replace' },
      { key: 'with', label: 'Remplacer par', type: 'text', default: '', when: (p) => p.op === 'replace' },
    ],
    summary: (p) =>
      p.op === 'template' ? String(p.template).slice(0, 30) : ({ upper: 'MAJUSCULES', lower: 'minuscules', capitalize: 'Majuscule initiale', truncate: `${p.max} caractères max`, replace: `${p.find} → ${p.with}`, trim: 'espaces enlevés' } as Record<string, string>)[String(p.op)],
  },
  {
    type: 'math',
    family: 'transform',
    label: 'Calcul',
    description: 'Opération sur un nombre.',
    inputs: [IN],
    outputs: [OUT],
    params: [
      {
        key: 'op',
        label: 'Opération',
        type: 'select',
        default: 'add',
        options: [
          ['add', '+'],
          ['sub', '−'],
          ['mul', '×'],
          ['div', '÷'],
          ['pct', '% de'],
          ['round', 'Arrondir'],
        ],
      },
      { key: 'operand', label: 'Nombre', type: 'number', default: 1, when: (p) => p.op !== 'round' },
      { key: 'decimals', label: 'Décimales', type: 'number', default: 0, min: 0 },
    ],
    summary: (p) => (p.op === 'round' ? 'arrondi' : `${{ add: '+', sub: '−', mul: '×', div: '÷', pct: '% de' }[String(p.op)]} ${p.operand}`),
  },
  {
    type: 'number',
    family: 'transform',
    label: 'Format nombre',
    description: 'Écrit un nombre à la française : 12 345,6 €, 75 %…',
    inputs: [IN],
    outputs: [OUT],
    params: [
      { key: 'decimals', label: 'Décimales', type: 'number', default: 0, min: 0 },
      { key: 'prefix', label: 'Avant', type: 'text', default: '' },
      { key: 'suffix', label: 'Après', type: 'text', default: '' },
    ],
  },
  {
    type: 'date',
    family: 'transform',
    label: 'Date et heure',
    description: 'Écrit la date ou l’heure (de la valeur reçue, sinon maintenant).',
    inputs: [IN],
    outputs: [OUT],
    params: [
      {
        key: 'format',
        label: 'Format',
        type: 'select',
        default: 'time',
        options: [
          ['time', '14:05'],
          ['long', 'lundi 7 décembre 2026'],
          ['short', '07/12/2026'],
          ['datetime', '07/12/2026 14:05'],
          ['ago', 'il y a 3 min'],
        ],
      },
    ],
  },

  // ---- Files et minuteries
  {
    type: 'queue',
    family: 'flow',
    label: 'File d’attente',
    description: 'Range les messages et les envoie un par un, toutes les N secondes ou sur demande.',
    inputs: [
      IN,
      { id: 'next', label: 'Suivant' },
      { id: 'clear', label: 'Vider' },
    ],
    outputs: [
      OUT,
      { id: 'empty', label: 'Vide' },
    ],
    params: [
      { key: 'every', label: 'Toutes les (s)', type: 'number', default: 8, min: 0, step: 0.5, hint: '0 = seulement avec « Suivant »' },
      { key: 'max', label: 'Taille max', type: 'number', default: 50, min: 1 },
    ],
    summary: (p) => (Number(p.every) > 0 ? `1 toutes les ${p.every} s` : 'sur « Suivant »'),
  },
  {
    type: 'moderation',
    family: 'flow',
    label: 'Modération',
    description: 'Les messages attendent ta validation dans la file de modération (Logique et Séquence).',
    inputs: [IN],
    outputs: [
      { id: 'out', label: 'Validé' },
      { id: 'no', label: 'Refusé' },
    ],
    params: [{ key: 'auto', label: 'Tout valider automatiquement', type: 'bool', default: false }],
    summary: (p) => (p.auto ? 'validation automatique' : 'validation manuelle'),
  },
  {
    type: 'delay',
    family: 'flow',
    label: 'Délai',
    description: 'Retarde chaque message.',
    inputs: [IN],
    outputs: [OUT],
    params: [{ key: 'seconds', label: 'Secondes', type: 'number', default: 2, min: 0, step: 0.5 }],
    summary: (p) => `${p.seconds} s`,
  },
  {
    type: 'countdown',
    family: 'flow',
    label: 'Compte à rebours',
    description: 'Envoie le temps restant chaque seconde, puis « Fin ».',
    inputs: [
      { id: 'start', label: 'Démarrer' },
      { id: 'stop', label: 'Arrêter' },
    ],
    outputs: [
      { id: 'out', label: 'Restant' },
      { id: 'end', label: 'Fin' },
    ],
    params: [{ key: 'seconds', label: 'Durée (s)', type: 'number', default: 60, min: 1 }],
    summary: (p) => `${p.seconds} s`,
  },
  {
    type: 'stopwatch',
    family: 'flow',
    label: 'Chronomètre',
    description: 'Envoie le temps écoulé chaque seconde.',
    inputs: [
      { id: 'start', label: 'Démarrer' },
      { id: 'stop', label: 'Arrêter' },
      { id: 'reset', label: 'Remise à zéro' },
    ],
    outputs: [OUT],
    params: [],
  },

  // ---- Actions
  {
    type: 'show',
    family: 'action',
    label: 'Afficher dans un synthé',
    description: 'Remplit les champs d’un élément du conducteur avec la donnée reçue, et peut le prendre à l’antenne.',
    inputs: [IN],
    outputs: [{ id: 'out', label: 'Fait' }],
    params: [
      { key: 'item', label: 'Élément', type: 'item', default: '' },
      { key: 'fields', label: 'Champs', type: 'mapping', default: {} },
      { key: 'take', label: 'Prendre à l’antenne', type: 'bool', default: true },
    ],
  },
  {
    type: 'take',
    family: 'action',
    label: 'Antenne',
    description: 'Prend un élément du conducteur à l’antenne.',
    inputs: [GO],
    outputs: [],
    params: [{ key: 'item', label: 'Élément', type: 'item', default: '' }],
  },
  {
    type: 'takeOut',
    family: 'action',
    label: 'Retirer',
    description: 'Retire un élément de l’antenne.',
    inputs: [GO],
    outputs: [],
    params: [{ key: 'item', label: 'Élément', type: 'item', default: '' }],
  },
  {
    type: 'log',
    family: 'action',
    label: 'Journal',
    description: 'Écrit la valeur reçue dans le journal des événements.',
    inputs: [IN],
    outputs: [],
    params: [{ key: 'label', label: 'Étiquette', type: 'text', default: '' }],
  },
];

export const NODE_MAP = new Map(NODES.map((n) => [n.type, n]));

export function nodeDef(type: string) {
  return NODE_MAP.get(type);
}

export function familyOf(type: string) {
  const f = nodeDef(type)?.family;
  return FAMILIES.find((x) => x.id === f) ?? FAMILIES[0];
}

export function defaultParams(def: NodeDef) {
  const p: Record<string, unknown> = {};
  for (const x of def.params) p[x.key] = structuredClone(x.default);
  return p;
}

/** Géométrie fixe des nœuds : les câbles se calculent sans mesurer le DOM. */
export const NODE_W = 210;
export const HEAD_H = 30;
export const ROW_H = 22;

export function portRows(def: NodeDef) {
  return Math.max(def.inputs.length, def.outputs.length, 1);
}

export function portPos(def: NodeDef, x: number, y: number, side: 'in' | 'out', port: string) {
  const list = side === 'in' ? def.inputs : def.outputs;
  const i = Math.max(0, list.findIndex((p) => p.id === port));
  return { x: side === 'in' ? x : x + NODE_W, y: y + HEAD_H + 6 + i * ROW_H + ROW_H / 2 };
}
