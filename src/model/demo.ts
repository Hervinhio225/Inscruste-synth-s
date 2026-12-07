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

export function demoProject(): Project {
  const lt = lowerThird();
  const b = bug();
  const nameId = lt.layers[0].id;
  const roleId = lt.layers[1].id;
  return {
    version: 1,
    name: 'Démo Incruste',
    scenes: [lt, b],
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
    ],
  };
}
