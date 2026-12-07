import { defaultProps, prop, uid } from './anim';
import { newEffect } from './effects';
import type { Project, RectLayer, Scene, TextLayer } from './types';

export const ACCENT = '#ff6a3d';

function text(over: Partial<TextLayer> & Pick<TextLayer, 'name' | 'text'>): TextLayer {
  return {
    id: uid('l'),
    kind: 'text',
    visible: true,
    locked: false,
    editable: false,
    anchorX: 0,
    anchorY: 0,
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
    fontSize: 48,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0,
    uppercase: false,
    props: defaultProps(),
    ...over,
  };
}

function rect(over: Partial<RectLayer> & Pick<RectLayer, 'name'>): RectLayer {
  return {
    id: uid('l'),
    kind: 'rect',
    visible: true,
    locked: false,
    editable: false,
    anchorX: 0,
    anchorY: 0,
    color: '#ffffff',
    radius: 0,
    props: defaultProps(),
    ...over,
  };
}

export function emptyScene(name: string): Scene {
  return { id: uid('s'), name, width: 1920, height: 1080, fps: 50, duration: 150, inEnd: 30, outStart: 120, layers: [] };
}

function lowerThird(): Scene {
  const name = text({
    name: 'Nom',
    text: 'Aïcha Koné',
    fontSize: 58,
    fontWeight: '800',
    editable: true,
    fieldName: 'Nom',
    maxWidth: 760,
    props: defaultProps({
      x: prop(186, [[8, 150], [24, 186], [110, 186], [122, 150, 'easeIn']]),
      y: prop(836),
      opacity: prop(100, [[8, 0], [22, 100], [110, 100], [120, 0]]),
    }),
  });
  const role = text({
    name: 'Fonction',
    text: 'Directrice de la rédaction',
    fontSize: 30,
    fontWeight: '500',
    color: '#e9e9ee',
    letterSpacing: 1,
    uppercase: true,
    editable: true,
    fieldName: 'Fonction',
    props: defaultProps({
      x: prop(186),
      y: prop(951),
      opacity: prop(100, [[16, 0], [28, 100], [106, 100], [114, 0]]),
    }),
  });
  const accent = rect({
    name: 'Filet accent',
    color: ACCENT,
    props: defaultProps({
      x: prop(140),
      y: prop(820),
      width: prop(14),
      height: prop(176, [[0, 0, 'easeOut'], [12, 176], [116, 176], [130, 0, 'easeIn']]),
    }),
  });
  const bar = rect({
    name: 'Bandeau nom',
    color: '#111216',
    props: defaultProps({
      x: prop(154),
      y: prop(820),
      width: prop(820, [[4, 0, 'easeOut'], [20, 820], [112, 820], [126, 0, 'easeIn']]),
      height: prop(112),
      opacity: prop(92),
    }),
  });
  const shadow = newEffect('shadow');
  shadow.params.distance.value = 10;
  shadow.params.blur.value = 14;
  shadow.params.alpha.value = 55;
  bar.effects = [shadow];
  const sub = rect({
    name: 'Bandeau fonction',
    color: ACCENT,
    props: defaultProps({
      x: prop(154),
      y: prop(932),
      width: prop(620, [[10, 0, 'easeOut'], [26, 620], [106, 620], [118, 0, 'easeIn']]),
      height: prop(64),
    }),
  });
  const sweep = newEffect('sweep');
  sweep.params.pos.keys = [
    { id: uid('k'), t: 34, v: -20, ease: 'easeInOut' },
    { id: uid('k'), t: 74, v: 120, ease: 'easeInOut' },
  ];
  sweep.params.alpha.value = 45;
  sub.effects = [sweep];
  return {
    id: 'scene_lt',
    name: 'Tiers inférieur',
    width: 1920,
    height: 1080,
    fps: 50,
    duration: 135,
    inEnd: 30,
    outStart: 104,
    layers: [name, role, accent, sub, bar],
  };
}

function bug(): Scene {
  const label = text({
    name: 'Texte logo',
    text: 'INCRUSTE TV',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 4,
    props: defaultProps({
      x: prop(1584),
      y: prop(82),
      opacity: prop(100, [[6, 0], [20, 100], [40, 100], [48, 0]]),
    }),
  });
  const live = text({
    name: 'Direct',
    text: '● DIRECT',
    fontSize: 20,
    fontWeight: '700',
    color: ACCENT,
    letterSpacing: 2,
    editable: true,
    fieldName: 'Mention',
    props: defaultProps({ x: prop(1586), y: prop(124), opacity: prop(100, [[12, 0], [24, 100], [40, 100], [46, 0]]) }),
  });
  const box = rect({
    name: 'Cartouche',
    color: '#1b1d24',
    fill: 'linear',
    color2: '#0b0c10',
    gradAngle: 180,
    radius: 10,
    strokeWidth: 1.5,
    strokeColor: '#ff6a3d',
    anchorX: 0.5,
    anchorY: 0.5,
    props: defaultProps({
      x: prop(1556),
      y: prop(64),
      width: prop(286),
      height: prop(100),
      opacity: prop(88),
      scale: prop(100, [[0, 60, 'back'], [16, 100], [40, 100], [50, 60, 'easeIn']]),
    }),
  });
  return {
    id: 'scene_bug',
    name: 'Logo chaîne',
    width: 1920,
    height: 1080,
    fps: 50,
    duration: 50,
    inEnd: 24,
    outStart: 38,
    layers: [label, live, box],
  };
}

/** Synthé « Commentaire en direct » piloté par la logique visuelle. */
function commentCard(): Scene {
  const X = 1160;
  const slide = (x: number) => prop(x, [[0, x + 90], [20, x], [128, x], [144, x + 90, 'easeIn']]);
  const fade = () => prop(100, [[0, 0], [14, 100], [132, 100], [146, 0]]);
  const card = rect({
    name: 'Carte',
    color: '#14161b',
    radius: 18,
    effects: [newEffect('shadow')],
    props: defaultProps({ x: slide(X), y: prop(560), width: prop(660), height: prop(156), opacity: fade() }),
  });
  const pill = rect({ name: 'Bandeau', color: ACCENT, radius: 6, props: defaultProps({ x: slide(X), y: prop(516), width: prop(420), height: prop(36), opacity: fade() }) });
  const pillText = text({
    name: 'Compteur',
    text: 'EN DIRECT · {{commentaires}} COMMENTAIRES',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
    maxWidth: 396,
    props: defaultProps({ x: slide(X + 14), y: prop(523), opacity: fade() }),
  });
  const avatar = rect({ name: 'Avatar', shape: 'ellipse', color: '#3f8cff', props: defaultProps({ x: slide(X + 26), y: prop(596), width: prop(84), height: prop(84), opacity: fade() }) });
  const initials = text({
    name: 'Initiales',
    text: 'AK',
    fontSize: 32,
    fontWeight: '800',
    align: 'center',
    maxWidth: 84,
    editable: true,
    fieldName: 'Initiales',
    props: defaultProps({ x: slide(X + 26), y: prop(618), opacity: fade() }),
  });
  const author = text({
    name: 'Auteur',
    text: 'Aïcha Koné',
    fontSize: 30,
    fontWeight: '800',
    color: ACCENT,
    maxWidth: 500,
    editable: true,
    fieldName: 'Auteur',
    props: defaultProps({ x: slide(X + 132), y: prop(588), opacity: fade() }),
  });
  const message = text({
    name: 'Commentaire',
    text: 'Très bonne émission ce soir !',
    fontSize: 28,
    fontWeight: '500',
    color: '#e9e9ee',
    maxWidth: 500,
    editable: true,
    fieldName: 'Commentaire',
    props: defaultProps({ x: slide(X + 132), y: prop(636), opacity: fade() }),
  });
  return {
    id: 'scene_comment',
    name: 'Commentaire en direct',
    width: 1920,
    height: 1080,
    fps: 50,
    duration: 150,
    inEnd: 24,
    outStart: 128,
    layers: [message, author, initials, avatar, pillText, pill, card],
  };
}

/** Logique de démonstration : commentaires (simulés) → filtre → modération → file → synthé. */
function commentLogic(itemId: string, sc: Scene) {
  const byName = (n: string) => sc.layers.find((l) => l.name === n)!.id;
  const n = (id: string, type: string, x: number, y: number, params: Record<string, unknown>, title?: string) => ({ id, type, x, y, params, title });
  const w = (a: string, ap: string, b: string, bp: string) => ({ id: uid('w'), from: { node: a, port: ap }, to: { node: b, port: bp } });
  return {
    id: uid('g'),
    name: 'Commentaires en direct',
    enabled: true,
    nodes: [
      n('n_fb', 'fbComments', 40, 40, { mode: 'sim', rate: 'normal', edge: true, liveId: '' }),
      n('n_count', 'varSet', 40, 230, { name: 'commentaires', op: 'inc' }, 'Compter les commentaires'),
      n('n_kw', 'keywords', 290, 40, { mode: 'none', words: 'arnaque, spam, imbécile, nul, idiot, www.', path: 'text' }, 'Liste noire'),
      n('n_empty', 'compare', 540, 40, { path: 'text', op: 'empty', operand: '' }, 'Commentaire vide ?'),
      n('n_mod', 'moderation', 790, 40, { auto: false }),
      n('n_queue', 'queue', 790, 230, { every: 8, max: 30 }, 'Un toutes les 8 s'),
      n('n_show', 'show', 1040, 230, {
        item: itemId,
        fields: { [byName('Auteur')]: '{author}', [byName('Initiales')]: '{initials}', [byName('Commentaire')]: '{text|90}' },
        take: true,
      }),
      n('n_log', 'log', 290, 230, { label: 'Rejeté' }),
    ],
    wires: [
      w('n_fb', 'out', 'n_kw', 'in'),
      w('n_fb', 'out', 'n_count', 'in'),
      w('n_kw', 'yes', 'n_empty', 'in'),
      w('n_kw', 'no', 'n_log', 'in'),
      w('n_empty', 'no', 'n_mod', 'in'),
      w('n_mod', 'out', 'n_queue', 'in'),
      w('n_queue', 'out', 'n_show', 'in'),
    ],
  };
}

export function demoProject(): Project {
  const lt = lowerThird();
  const b = bug();
  const cc = commentCard();
  const nameId = lt.layers[0].id;
  const roleId = lt.layers[1].id;
  const commentItem = uid('r');
  const ccFields: Record<string, string> = {};
  for (const l of cc.layers) if (l.editable && l.kind === 'text') ccFields[l.id] = l.text;
  return {
    version: 1,
    name: 'Démo Incruste',
    scenes: [lt, b, cc],
    variables: [{ id: uid('v'), name: 'commentaires', value: '0' }],
    logic: [commentLogic(commentItem, cc)],
    rundown: [
      { id: uid('r'), sceneId: b.id, label: 'Logo permanent', channel: 2, fields: {} },
      {
        id: uid('r'),
        sceneId: lt.id,
        label: 'Invitée 1',
        channel: 1,
        fields: { [nameId]: 'Aïcha Koné', [roleId]: 'Directrice de la rédaction' },
      },
      {
        id: uid('r'),
        sceneId: lt.id,
        label: 'Invité 2',
        channel: 1,
        fields: { [nameId]: 'Yao Kouassi', [roleId]: 'Économiste' },
      },
      { id: commentItem, sceneId: cc.id, label: 'Commentaire', channel: 3, fields: ccFields },
    ],
  };
}
