import {
  BevelFilter,
  ColorOverlayFilter,
  DropShadowFilter,
  GlitchFilter,
  GlowFilter,
  MotionBlurFilter,
  OutlineFilter,
  RGBSplitFilter,
  AdjustmentFilter,
} from 'pixi-filters';
import { BlurFilter, Container, FillGradient, Filter, Graphics, Point, Sprite, Text, Texture } from 'pixi.js';
import { evalLayer, evalProp } from '../model/anim';
import type { Effect, Layer, RectLayer, Scene } from '../model/types';
import { createSweepFilter, updateSweep } from './sweepFilter';

interface FxSlot {
  type: string;
  filter: Filter;
  /** Valeur qui oblige à recréer le filtre si elle change (ex. portée de la lueur). */
  sig?: string;
  glitchStep?: number;
}

interface Node {
  kind: Layer['kind'];
  root: Container;
  gfx?: Graphics;
  text?: Text;
  sprite?: Sprite;
  textSig?: string;
  gradSig?: string;
  gradient?: FillGradient;
  blur?: BlurFilter;
  fx: Map<string, FxSlot>;
  /** Taille locale (avant échelle) utilisée pour l'ancrage, la sélection et le test de clic. */
  w: number;
  h: number;
}

const textureCache = new Map<string, Texture>();
const loading = new Set<string>();

function getTexture(src: string, onReady: () => void): Texture | null {
  if (!src) return null;
  const hit = textureCache.get(src);
  if (hit) return hit;
  if (!loading.has(src)) {
    loading.add(src);
    const img = new Image();
    img.onload = () => {
      textureCache.set(src, Texture.from(img));
      loading.delete(src);
      onReady();
    };
    img.src = src;
  }
  return null;
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', '').slice(0, 6), 16) || 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = hexToNum(hex);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Dessine un synthé (scène) dans un conteneur PixiJS, à un instant donné.
 * Réutilisé par l'Éditeur, la Prévisualisation, l'Antenne et la page de sortie OBS.
 */
export class SceneRenderer {
  readonly root = new Container();
  private nodes = new Map<string, Node>();

  /**
   * Rendu de la scène à l'image `t`.
   * @param overrides textes remplacés (champs du direct)
   * @param pixelScale taille d'un pixel du synthé à l'écran, pour que les effets gardent la même allure
   */
  render(scene: Scene, t: number, overrides?: Record<string, string>, pixelScale = 1) {
    const seen = new Set<string>();
    const order: Container[] = [];
    const masks = new Set<string>();
    for (const l of scene.layers) if (l.maskId) masks.add(l.maskId);

    for (let i = scene.layers.length - 1; i >= 0; i--) {
      const layer = scene.layers[i];
      seen.add(layer.id);
      let node = this.nodes.get(layer.id);
      if (!node || node.kind !== layer.kind) {
        if (node) node.root.destroy({ children: true });
        node = this.createNode(layer);
        this.nodes.set(layer.id, node);
      }
      this.updateNode(node, layer, t, scene.fps, overrides?.[layer.id], pixelScale);
      order.push(node.root);
    }
    for (const [id, node] of this.nodes) {
      if (!seen.has(id)) {
        node.root.destroy({ children: true });
        this.nodes.delete(id);
      }
    }
    order.forEach((c, i) => {
      if (c.parent !== this.root) this.root.addChild(c);
      if (this.root.getChildIndex(c) !== i) this.root.setChildIndex(c, i);
    });

    // Masques : le calque masque découpe le calque qui le référence et n'est pas affiché lui-même.
    for (const layer of scene.layers) {
      const node = this.nodes.get(layer.id)!;
      const maskNode = layer.maskId ? this.nodes.get(layer.maskId) : undefined;
      const wanted = maskNode ? maskNode.root : null;
      const inverse = !!layer.maskInvert;
      const cur = node.root.mask;
      const curInv = (node.root as Container & { _maskInverse?: boolean })._maskInverse;
      if (cur !== wanted || curInv !== inverse) {
        if (wanted) node.root.setMask({ mask: wanted, inverse });
        else node.root.mask = null;
        (node.root as Container & { _maskInverse?: boolean })._maskInverse = inverse;
      }
      if (masks.has(layer.id)) {
        // Un masque doit rester rendable : on garde visible mais l'objet n'est pas dessiné à l'écran.
        node.root.visible = layer.visible;
        node.root.alpha = 1;
      }
    }
  }

  private createNode(layer: Layer): Node {
    const root = new Container();
    root.label = layer.id;
    const node: Node = { kind: layer.kind, root, w: 0, h: 0, fx: new Map() };
    if (layer.kind === 'rect') {
      node.gfx = new Graphics();
      root.addChild(node.gfx);
    } else if (layer.kind === 'text') {
      node.text = new Text({ text: '' });
      root.addChild(node.text);
    } else {
      node.sprite = new Sprite();
      root.addChild(node.sprite);
      node.gfx = new Graphics();
      root.addChild(node.gfx);
    }
    return node;
  }

  private drawShape(node: Node, layer: RectLayer, w: number, h: number) {
    const g = node.gfx!;
    g.clear();
    if (w <= 0.01 || h <= 0.01) return;
    if (layer.shape === 'ellipse') g.ellipse(w / 2, h / 2, w / 2, h / 2);
    else {
      const radius = Math.min(layer.radius, w / 2, h / 2);
      if (radius > 0) g.roundRect(0, 0, w, h, radius);
      else g.rect(0, 0, w, h);
    }
    if (layer.fill === 'linear') {
      const a = (((layer.gradAngle ?? 0) - 90) * Math.PI) / 180;
      const sig = `${layer.color}|${layer.color2}|${layer.gradAngle}`;
      if (sig !== node.gradSig || !node.gradient) {
        node.gradient?.destroy();
        const dx = Math.cos(a) / 2;
        const dy = Math.sin(a) / 2;
        node.gradient = new FillGradient({
          type: 'linear',
          start: { x: 0.5 - dx, y: 0.5 - dy },
          end: { x: 0.5 + dx, y: 0.5 + dy },
          colorStops: [
            { offset: 0, color: layer.color },
            { offset: 1, color: layer.color2 ?? '#000000' },
          ],
          textureSpace: 'local',
        });
        node.gradSig = sig;
      }
      g.fill(node.gradient);
    } else {
      g.fill({ color: hexToNum(layer.color) });
    }
    if ((layer.strokeWidth ?? 0) > 0) g.stroke({ width: layer.strokeWidth, color: hexToNum(layer.strokeColor ?? '#ffffff'), alignment: 1 });
  }

  private updateNode(node: Node, layer: Layer, t: number, fps: number, override: string | undefined, px: number) {
    const v = evalLayer(layer, t);
    const r = node.root;
    r.visible = layer.visible && v.opacity > 0.01;
    r.alpha = Math.max(0, Math.min(1, v.opacity / 100));

    if (layer.kind === 'rect' && node.gfx) {
      const w = Math.max(0, v.width);
      const h = Math.max(0, v.height);
      this.drawShape(node, layer, w, h);
      node.w = w;
      node.h = h;
    } else if (layer.kind === 'text' && node.text) {
      const raw = override ?? layer.text;
      const str = layer.uppercase ? raw.toUpperCase() : raw;
      const sig = [str, layer.fontFamily, layer.fontSize, layer.fontWeight, layer.color, layer.letterSpacing, layer.align, layer.lineHeight].join('|');
      if (sig !== node.textSig) {
        node.text.text = str;
        node.text.style = {
          fontFamily: layer.fontFamily,
          fontSize: layer.fontSize,
          fontWeight: layer.fontWeight,
          fill: layer.color,
          letterSpacing: layer.letterSpacing,
          align: layer.align ?? 'left',
          lineHeight: layer.lineHeight ? layer.fontSize * layer.lineHeight : undefined,
        };
        node.textSig = sig;
      }
      // Texte qui s'adapte : au-delà de la largeur max, il rétrécit pour tenir dans la boîte.
      node.text.scale.set(1);
      const natW = node.text.width;
      const natH = node.text.height;
      const max = layer.maxWidth ?? 0;
      const fit = max > 0 && natW > max ? max / natW : 1;
      node.text.scale.set(fit);
      const align = layer.align ?? 'left';
      const boxW = max > 0 ? max : natW;
      node.text.x = align === 'center' ? (boxW - natW * fit) / 2 : align === 'right' ? boxW - natW * fit : 0;
      node.text.y = (natH - natH * fit) / 2;
      node.w = boxW;
      node.h = natH;
    } else if (layer.kind === 'image' && node.sprite && node.gfx) {
      const w = Math.max(0, v.width);
      const h = Math.max(0, v.height);
      const tex = getTexture(layer.src, () => undefined);
      node.gfx.clear();
      if (tex) {
        if (node.sprite.texture !== tex) node.sprite.texture = tex;
        node.sprite.visible = true;
        node.sprite.width = w;
        node.sprite.height = h;
      } else {
        node.sprite.visible = false;
        // Emplacement vide : cadre barré pour montrer où ira l'image.
        node.gfx.rect(0, 0, w, h).fill({ color: 0x2a2c33, alpha: 0.8 }).stroke({ width: 2, color: 0x6b6f7d });
        node.gfx.moveTo(0, 0).lineTo(w, h).moveTo(w, 0).lineTo(0, h).stroke({ width: 1, color: 0x6b6f7d });
      }
      node.w = w;
      node.h = h;
    }

    r.pivot.set(layer.anchorX * node.w, layer.anchorY * node.h);
    r.position.set(v.x + layer.anchorX * node.w, v.y + layer.anchorY * node.h);
    r.scale.set(v.scale / 100);
    r.rotation = (v.rotation * Math.PI) / 180;

    // Effets : on garde le même tableau tant que la pile ne change pas, pour ne pas recompiler.
    const k = px * (v.scale / 100);
    const filters: Filter[] = [];
    const seen = new Set<string>();
    for (const fx of layer.effects ?? []) {
      if (!fx.enabled) continue;
      const f = this.updateEffect(node, fx, t, fps, k);
      if (f) {
        filters.push(f);
        seen.add(fx.id);
      }
    }
    for (const [id, slot] of node.fx)
      if (!seen.has(id)) {
        slot.filter.destroy();
        node.fx.delete(id);
      }
    if (v.blur > 0.05) {
      if (!node.blur) node.blur = new BlurFilter({ strength: v.blur, quality: 4 });
      node.blur.strength = v.blur * px;
      filters.push(node.blur);
    }
    const cur = (r.filters as Filter[] | null) ?? [];
    const same = cur.length === filters.length && cur.every((f, i) => f === filters[i]);
    if (!same) r.filters = filters.length ? filters : null;
  }

  private updateEffect(node: Node, fx: Effect, t: number, fps: number, k: number): Filter | null {
    const p = (key: string) => (fx.params[key] ? evalProp(fx.params[key], t) : 0);
    const c = (key: string) => fx.colors[key] ?? '#ffffff';
    let slot = node.fx.get(fx.id);
    const make = (filter: Filter, sig?: string) => {
      slot?.filter.destroy();
      slot = { type: fx.type, filter, sig };
      node.fx.set(fx.id, slot);
      return slot;
    };

    switch (fx.type) {
      case 'glow': {
        const dist = Math.max(1, Math.round(p('distance') * k));
        const sig = String(Math.min(60, dist));
        if (!slot || slot.sig !== sig) make(new GlowFilter({ distance: Math.min(60, dist), quality: 0.2 }), sig);
        const f = slot!.filter as GlowFilter;
        f.outerStrength = p('outer');
        f.innerStrength = p('inner');
        f.color = c('color');
        f.alpha = p('alpha') / 100;
        return f;
      }
      case 'sweep': {
        if (!slot) make(createSweepFilter());
        updateSweep(slot!.filter, p('pos') / 100, p('width') / 100, p('angle'), p('alpha') / 100, hexToRgb(c('color')));
        return slot!.filter;
      }
      case 'shadow': {
        if (!slot) make(new DropShadowFilter({ quality: 4 }));
        const f = slot!.filter as DropShadowFilter;
        const a = (p('angle') * Math.PI) / 180;
        f.offset = { x: Math.cos(a) * p('distance') * k, y: Math.sin(a) * p('distance') * k };
        f.blur = p('blur') * k;
        f.alpha = p('alpha') / 100;
        f.color = c('color');
        return f;
      }
      case 'outline': {
        if (!slot) make(new OutlineFilter({ quality: 0.2 }));
        const f = slot!.filter as OutlineFilter;
        f.thickness = p('thickness') * k;
        f.color = c('color');
        f.alpha = p('alpha') / 100;
        return f;
      }
      case 'bevel': {
        if (!slot) make(new BevelFilter());
        const f = slot!.filter as BevelFilter;
        f.thickness = p('thickness') * k;
        f.rotation = p('angle');
        f.lightAlpha = p('light') / 100;
        f.shadowAlpha = p('shade') / 100;
        return f;
      }
      case 'adjust': {
        if (!slot) make(new AdjustmentFilter());
        const f = slot!.filter as AdjustmentFilter;
        f.brightness = p('brightness') / 100;
        f.contrast = p('contrast') / 100;
        f.saturation = p('saturation') / 100;
        return f;
      }
      case 'tint': {
        if (!slot) make(new ColorOverlayFilter());
        const f = slot!.filter as ColorOverlayFilter;
        f.color = c('color');
        f.alpha = p('alpha') / 100;
        return f;
      }
      case 'motionblur': {
        if (!slot) make(new MotionBlurFilter({ kernelSize: 15 }));
        const f = slot!.filter as MotionBlurFilter;
        const a = (p('angle') * Math.PI) / 180;
        f.velocity = { x: Math.cos(a) * p('amount') * k, y: Math.sin(a) * p('amount') * k };
        return f;
      }
      case 'glitch': {
        if (!slot) make(new GlitchFilter({ fillMode: 0, average: false }));
        const f = slot!.filter as GlitchFilter;
        const slices = Math.max(2, Math.round(p('slices')));
        if (f.slices !== slices) f.slices = slices;
        f.offset = p('amount') * k;
        // Le motif change `vitesse` fois par seconde, de façon reproductible à l'image près.
        const step = Math.floor((t / fps) * Math.max(0, p('speed')));
        if (slot!.glitchStep !== step) {
          slot!.glitchStep = step;
          f.seed = hash(step);
          f.shuffle();
        }
        return f;
      }
      case 'rgbsplit': {
        if (!slot) make(new RGBSplitFilter());
        const f = slot!.filter as RGBSplitFilter;
        const a = p('amount') * k;
        f.red = { x: -a, y: 0 };
        f.green = { x: 0, y: 0 };
        f.blue = { x: a, y: 0 };
        return f;
      }
    }
    return null;
  }

  /** Les quatre coins d'un calque, dans le repère de la scène. */
  corners(layerId: string): Point[] | null {
    const node = this.nodes.get(layerId);
    if (!node) return null;
    const pts = [new Point(0, 0), new Point(node.w, 0), new Point(node.w, node.h), new Point(0, node.h)];
    return pts.map((p) => this.root.toLocal(node.root.toGlobal(p)));
  }

  /** Calque le plus haut sous un point (repère de la scène). Les masques se sélectionnent par la liste des calques. */
  hitTest(scene: Scene, x: number, y: number): string | null {
    const masks = new Set(scene.layers.map((l) => l.maskId).filter(Boolean));
    for (const layer of scene.layers) {
      if (!layer.visible || layer.locked || masks.has(layer.id)) continue;
      const node = this.nodes.get(layer.id);
      if (!node || !node.root.visible) continue;
      const local = node.root.toLocal(this.root.toGlobal(new Point(x, y)));
      if (local.x >= 0 && local.y >= 0 && local.x <= node.w && local.y <= node.h) return layer.id;
    }
    return null;
  }

  destroy() {
    this.root.destroy({ children: true });
    this.nodes.clear();
  }
}
