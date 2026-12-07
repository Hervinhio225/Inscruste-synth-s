import { Application, Container, Graphics, Rectangle, Texture, TilingSprite } from 'pixi.js';
import { useEffect, useRef } from 'react';
import { evalLayer } from '../model/anim';
import { currentScene, useStore } from '../store';
import { SceneRenderer } from './SceneRenderer';
import { applyLibItem, readLibItem } from '../ui/LibraryPanel';

const ACCENT_NUM = 0xff6a3d;


function checkerTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d1e22';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#24262b';
  g.fillRect(0, 0, 16, 16);
  g.fillRect(16, 16, 16, 16);
  return Texture.from(c);
}

type Drag =
  | { kind: 'move'; layerId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { kind: 'resize'; layerId: string; startX: number; startY: number; origW: number; origH: number; scale: number }
  | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number };

export function EditorCanvas() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    const app = new Application();
    const renderer = new SceneRenderer({ audio: true, placeholders: true });
    let pan = { x: 0, y: 0 };
    let drag: Drag | null = null;
    let view = { scale: 1, ox: 0, oy: 0 };
    let cleanup = () => {};

    (async () => {
      await app.init({ preference: 'webgl', backgroundAlpha: 0, antialias: true, resizeTo: el, autoDensity: true, resolution: window.devicePixelRatio || 1 });
      if (disposed) {
        app.destroy(true);
        return;
      }
      el.appendChild(app.canvas);

      const world = new Container();
      const shadow = new Graphics();
      const checker = new TilingSprite({ texture: checkerTexture(), width: 1920, height: 1080 });
      const clip = new Graphics();
      const overlay = new Graphics();
      const selection = new Graphics();
      world.addChild(shadow, checker, renderer.root, clip, overlay, selection);
      renderer.root.mask = clip;
      app.stage.addChild(world);

      const toScene = (clientX: number, clientY: number) => {
        const r = app.canvas.getBoundingClientRect();
        return { x: (clientX - r.left - view.ox) / view.scale, y: (clientY - r.top - view.oy) / view.scale };
      };

      app.ticker.add(() => {
        const s = useStore.getState();
        const scene = currentScene(s);
        if (!scene) return;
        const W = app.screen.width;
        const H = app.screen.height;
        const fit = Math.min((W - 64) / scene.width, (H - 64) / scene.height);
        const scale = s.zoom === 'fit' ? fit : s.zoom;
        view = {
          scale,
          ox: (W - scene.width * scale) / 2 + pan.x,
          oy: (H - scene.height * scale) / 2 + pan.y,
        };
        world.scale.set(scale);
        world.position.set(view.ox, view.oy);

        checker.width = scene.width;
        checker.height = scene.height;
        shadow.clear().rect(-1 / scale, -1 / scale, scene.width + 2 / scale, scene.height + 2 / scale).stroke({ width: 1 / scale, color: 0x3a3c44 });
        clip.clear().rect(0, 0, scene.width, scene.height).fill(0xffffff);

        renderer.render(scene, s.time, undefined, scale);

        overlay.clear();
        const lw = 1 / scale;
        if (s.showGrid) {
          for (let x = 0; x <= scene.width; x += 120) overlay.moveTo(x, 0).lineTo(x, scene.height);
          for (let y = 0; y <= scene.height; y += 120) overlay.moveTo(0, y).lineTo(scene.width, y);
          overlay.stroke({ width: lw, color: 0xffffff, alpha: 0.08 });
        }
        if (s.showSafe) {
          const act = 0.05;
          const tit = 0.1;
          overlay
            .rect(scene.width * act, scene.height * act, scene.width * (1 - 2 * act), scene.height * (1 - 2 * act))
            .stroke({ width: lw, color: 0x7fd0ff, alpha: 0.35 });
          overlay
            .rect(scene.width * tit, scene.height * tit, scene.width * (1 - 2 * tit), scene.height * (1 - 2 * tit))
            .stroke({ width: lw, color: 0x7fd0ff, alpha: 0.55 });
          const cx = scene.width / 2;
          const cy = scene.height / 2;
          overlay.moveTo(cx - 14, cy).lineTo(cx + 14, cy).moveTo(cx, cy - 14).lineTo(cx, cy + 14).stroke({ width: lw, color: 0x7fd0ff, alpha: 0.55 });
        }

        selection.clear();
        // Contour des masques du calque sélectionné (ou du masque lui-même).
        for (const l of scene.layers) {
          if (!l.maskId) continue;
          if (s.selectedLayerId !== l.id && s.selectedLayerId !== l.maskId) continue;
          const mc = renderer.corners(l.maskId);
          if (mc) selection.poly(mc.flatMap((q) => [q.x, q.y]), true).stroke({ width: 1.5 / scale, color: 0x7fd0ff, alpha: 0.9 });
        }
        if (s.selectedLayerId) {
          const c = renderer.corners(s.selectedLayerId);
          const layer = scene.layers.find((l) => l.id === s.selectedLayerId);
          if (c && layer) {
            selection.poly(c.flatMap((p) => [p.x, p.y]), true).stroke({ width: 1.5 / scale, color: ACCENT_NUM });
            const hs = 5 / scale;
            for (const p of c) selection.rect(p.x - hs, p.y - hs, hs * 2, hs * 2).fill(0xffffff).stroke({ width: 1 / scale, color: ACCENT_NUM });
          }
        }
      });

      const onDown = (e: PointerEvent) => {
        const s = useStore.getState();
        const scene = currentScene(s);
        const p = toScene(e.clientX, e.clientY);
        el.setPointerCapture(e.pointerId);

        if (s.tool === 'hand' || e.button === 1) {
          drag = { kind: 'pan', startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
          return;
        }
        if (s.tool === 'zoom') {
          const cur = s.zoom === 'fit' ? view.scale : s.zoom;
          s.set({ zoom: e.altKey ? Math.max(0.1, cur / 1.25) : Math.min(4, cur * 1.25) });
          return;
        }
        if (s.tool === 'text') {
          s.addLayer('text', Math.round(p.x), Math.round(p.y));
          return;
        }
        if (s.tool === 'rect') {
          s.addLayer('rect', Math.round(p.x), Math.round(p.y));
          return;
        }
        if (s.tool === 'ellipse') {
          s.addLayer('rect', Math.round(p.x), Math.round(p.y), { shape: 'ellipse', name: 'Ellipse' } as never);
          return;
        }
        if (s.tool === 'image') {
          window.dispatchEvent(new CustomEvent('incruste:import-image', { detail: { x: p.x, y: p.y } }));
          return;
        }
        if (s.tool === 'mask') {
          // Outil Masque : clic sur un calque = masque rectangulaire à sa taille, prêt à animer.
          const hit = renderer.hitTest(scene, p.x, p.y) ?? s.selectedLayerId;
          const c = hit && renderer.corners(hit);
          if (!hit || !c) {
            s.set({ status: 'Clique sur un calque pour lui créer un masque' });
            return;
          }
          const xs = c.map((q) => q.x);
          const ys = c.map((q) => q.y);
          const x0 = Math.min(...xs);
          const y0 = Math.min(...ys);
          s.addMask(hit, { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 });
          return;
        }

        // Outil Sélection : poignée de redimensionnement du calque sélectionné ?
        if (s.selectedLayerId) {
          const layer = scene.layers.find((l) => l.id === s.selectedLayerId);
          const c = renderer.corners(s.selectedLayerId);
          if (layer && c && layer.kind !== 'text' && !layer.locked) {
            const br = c[2];
            if (Math.hypot(br.x - p.x, br.y - p.y) < 10 / view.scale) {
              const v = evalLayer(layer, s.time);
              drag = { kind: 'resize', layerId: layer.id, startX: p.x, startY: p.y, origW: v.width, origH: v.height, scale: v.scale / 100 };
              return;
            }
          }
        }
        const hit = renderer.hitTest(scene, p.x, p.y);
        s.select(hit);
        if (hit) {
          const layer = scene.layers.find((l) => l.id === hit)!;
          const v = evalLayer(layer, s.time);
          drag = { kind: 'move', layerId: hit, startX: p.x, startY: p.y, origX: v.x, origY: v.y, moved: false };
        }
      };

      const onMove = (e: PointerEvent) => {
        if (!drag) {
          const s = useStore.getState();
          el.style.cursor =
            s.tool === 'hand' ? 'grab' : s.tool === 'zoom' ? 'zoom-in' : s.tool === 'text' ? 'text' : s.tool === 'select' ? 'default' : 'crosshair';
          return;
        }
        const s = useStore.getState();
        if (drag.kind === 'pan') {
          pan = { x: drag.origPanX + e.clientX - drag.startX, y: drag.origPanY + e.clientY - drag.startY };
          return;
        }
        const p = toScene(e.clientX, e.clientY);
        let dx = p.x - drag.startX;
        let dy = p.y - drag.startY;
        if (drag.kind === 'move') {
          if (!drag.moved && Math.hypot(dx, dy) * view.scale < 3) return;
          drag.moved = true;
          if (e.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) dy = 0;
            else dx = 0;
          }
          s.setPropValue(drag.layerId, 'x', Math.round(drag.origX + dx), `drag:${drag.layerId}`);
          s.setPropValue(drag.layerId, 'y', Math.round(drag.origY + dy), `drag:${drag.layerId}`);
        } else if (drag.kind === 'resize') {
          s.setPropValue(drag.layerId, 'width', Math.max(1, Math.round(drag.origW + dx / drag.scale)), `resize:${drag.layerId}`);
          s.setPropValue(drag.layerId, 'height', Math.max(1, Math.round(drag.origH + dy / drag.scale)), `resize:${drag.layerId}`);
        }
      };

      const onUp = () => {
        drag = null;
      };

      const onWheel = (e: WheelEvent) => {
        if (!(e.ctrlKey || e.metaKey)) {
          pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY };
          e.preventDefault();
          return;
        }
        e.preventDefault();
        const s = useStore.getState();
        const cur = s.zoom === 'fit' ? view.scale : s.zoom;
        s.set({ zoom: Math.max(0.1, Math.min(4, cur * (e.deltaY < 0 ? 1.1 : 1 / 1.1))) });
      };

      const onFit = () => {
        pan = { x: 0, y: 0 };
      };

      // Glisser-déposer depuis la Bibliothèque : l'effet ou l'animation va au calque sous la souris.
      const onDragOver = (e: DragEvent) => {
        if (e.dataTransfer?.types.includes('application/x-incruste')) e.preventDefault();
      };
      const onDrop = (e: DragEvent) => {
        const item = readLibItem(e);
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        const s = useStore.getState();
        const p = toScene(e.clientX, e.clientY);
        const hit = renderer.hitTest(currentScene(s), p.x, p.y) ?? s.selectedLayerId;
        if (hit) applyLibItem(item, hit);
        else s.set({ status: 'Dépose l’élément sur un calque' });
      };
      el.addEventListener('dragover', onDragOver);
      el.addEventListener('drop', onDrop);
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('incruste:fit', onFit);
      app.stage.hitArea = new Rectangle(0, 0, 1e5, 1e5);
      cleanup = () => {
        el.removeEventListener('dragover', onDragOver);
        el.removeEventListener('drop', onDrop);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('wheel', onWheel);
        window.removeEventListener('incruste:fit', onFit);
      };
    })();

    return () => {
      disposed = true;
      cleanup();
      try {
        renderer.destroy();
        app.destroy(true);
      } catch {
        /* application pas encore initialisée */
      }
    };
  }, []);

  return <div className="stage-host" ref={host} />;
}
