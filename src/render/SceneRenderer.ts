import { BlurFilter, Container, Graphics, Point, Sprite, Text, Texture } from 'pixi.js';
import { evalLayer } from '../model/anim';
import type { Layer, Scene } from '../model/types';

interface Node {
  kind: Layer['kind'];
  root: Container;
  gfx?: Graphics;
  text?: Text;
  sprite?: Sprite;
  textSig?: string;
  src?: string;
  blur?: BlurFilter;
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

/**
 * Dessine un synthé (scène) dans un conteneur PixiJS, à un instant donné.
 * Réutilisé par l'Éditeur, la Prévisualisation et l'Antenne.
 */
export class SceneRenderer {
  readonly root = new Container();
  private nodes = new Map<string, Node>();
  private needsRedraw = false;

  /** Rendu de la scène à l'image `t`, avec éventuellement des textes remplacés (champs du direct). */
  render(scene: Scene, t: number, overrides?: Record<string, string>) {
    const seen = new Set<string>();
    const order: Container[] = [];
    for (let i = scene.layers.length - 1; i >= 0; i--) {
      const layer = scene.layers[i];
      seen.add(layer.id);
      let node = this.nodes.get(layer.id);
      if (!node || node.kind !== layer.kind) {
        if (node) node.root.destroy({ children: true });
        node = this.createNode(layer);
        this.nodes.set(layer.id, node);
      }
      this.updateNode(node, layer, t, overrides?.[layer.id]);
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
  }

  /** Indique qu'une image vient de finir de charger : un nouveau rendu est utile. */
  consumeRedraw(): boolean {
    const r = this.needsRedraw;
    this.needsRedraw = false;
    return r;
  }

  private createNode(layer: Layer): Node {
    const root = new Container();
    root.label = layer.id;
    const node: Node = { kind: layer.kind, root, w: 0, h: 0 };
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

  private updateNode(node: Node, layer: Layer, t: number, override?: string) {
    const v = evalLayer(layer, t);
    const r = node.root;
    r.visible = layer.visible && v.opacity > 0.01;
    r.alpha = Math.max(0, Math.min(1, v.opacity / 100));

    if (layer.kind === 'rect' && node.gfx) {
      const w = Math.max(0, v.width);
      const h = Math.max(0, v.height);
      node.gfx.clear();
      if (w > 0.01 && h > 0.01) {
        const radius = Math.min(layer.radius, w / 2, h / 2);
        if (radius > 0) node.gfx.roundRect(0, 0, w, h, radius);
        else node.gfx.rect(0, 0, w, h);
        node.gfx.fill({ color: hexToNum(layer.color) });
      }
      node.w = w;
      node.h = h;
    } else if (layer.kind === 'text' && node.text) {
      const raw = override ?? layer.text;
      const str = layer.uppercase ? raw.toUpperCase() : raw;
      const sig = [str, layer.fontFamily, layer.fontSize, layer.fontWeight, layer.color, layer.letterSpacing].join('|');
      if (sig !== node.textSig) {
        node.text.text = str;
        node.text.style = {
          fontFamily: layer.fontFamily,
          fontSize: layer.fontSize,
          fontWeight: layer.fontWeight,
          fill: layer.color,
          letterSpacing: layer.letterSpacing,
        };
        node.textSig = sig;
      }
      node.w = node.text.width;
      node.h = node.text.height;
    } else if (layer.kind === 'image' && node.sprite && node.gfx) {
      const w = Math.max(0, v.width);
      const h = Math.max(0, v.height);
      const tex = getTexture(layer.src, () => (this.needsRedraw = true));
      node.gfx.clear();
      if (tex) {
        if (node.sprite.texture !== tex) node.sprite.texture = tex;
        node.sprite.visible = true;
        node.sprite.width = w;
        node.sprite.height = h;
      } else {
        node.sprite.visible = false;
        // Emplacement vide : cadre hachuré pour montrer où ira l'image.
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

    if (v.blur > 0.05) {
      if (!node.blur) node.blur = new BlurFilter({ strength: v.blur, quality: 4 });
      node.blur.strength = v.blur;
      r.filters = [node.blur];
    } else if (r.filters) {
      r.filters = null;
    }
  }

  /** Les quatre coins d'un calque, dans le repère de la scène. */
  corners(layerId: string): Point[] | null {
    const node = this.nodes.get(layerId);
    if (!node) return null;
    const pts = [new Point(0, 0), new Point(node.w, 0), new Point(node.w, node.h), new Point(0, node.h)];
    return pts.map((p) => this.root.toLocal(node.root.toGlobal(p)));
  }

  /** Calque le plus haut sous un point (repère de la scène). */
  hitTest(scene: Scene, x: number, y: number): string | null {
    for (const layer of scene.layers) {
      if (!layer.visible || layer.locked) continue;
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
