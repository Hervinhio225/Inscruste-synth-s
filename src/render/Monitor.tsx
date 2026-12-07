import { Application, Container, Graphics } from 'pixi.js';
import { useEffect, useRef } from 'react';
import type { Scene } from '../model/types';
import { SceneRenderer } from './SceneRenderer';

export interface MonitorLayer {
  key: string;
  scene: Scene;
  t: number;
  fields?: Record<string, string>;
  /** Plus la couche est haute, plus le synthé est dessiné au-dessus. */
  channel: number;
  /** Horloge des médias en secondes (par défaut : t / fps). */
  clock?: number;
}

/** Moniteur vidéo 16:9 : affiche une pile de synthés, lue à chaque image via `getLayers`. */
export function Monitor({
  getLayers,
  width = 1920,
  height = 1080,
  audio = false,
}: {
  getLayers: () => MonitorLayer[];
  width?: number;
  height?: number;
  audio?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const getter = useRef(getLayers);
  getter.current = getLayers;
  const audioRef = useRef(audio);
  audioRef.current = audio;

  useEffect(() => {
    const el = host.current!;
    const app = new Application();
    const renderers = new Map<string, SceneRenderer>();
    let disposed = false;
    (async () => {
      await app.init({ preference: 'webgl', backgroundAlpha: 0, antialias: true, resizeTo: el, autoDensity: true, resolution: window.devicePixelRatio || 1 });
      if (disposed) {
        app.destroy(true);
        return;
      }
      el.appendChild(app.canvas);
      const world = new Container();
      const bg = new Graphics();
      const content = new Container();
      const clip = new Graphics();
      world.addChild(bg, content, clip);
      content.mask = clip;
      app.stage.addChild(world);

      app.ticker.add(() => {
        const scale = Math.min(app.screen.width / width, app.screen.height / height);
        world.scale.set(scale);
        world.position.set((app.screen.width - width * scale) / 2, (app.screen.height - height * scale) / 2);
        bg.clear().rect(0, 0, width, height).fill(0x0b0b0d);
        clip.clear().rect(0, 0, width, height).fill(0xffffff);

        const layers = [...getter.current()].sort((a, b) => a.channel - b.channel);
        const seen = new Set<string>();
        layers.forEach((l, i) => {
          seen.add(l.key);
          let r = renderers.get(l.key);
          if (!r) {
            r = new SceneRenderer({ audio: audioRef.current });
            renderers.set(l.key, r);
            content.addChild(r.root);
          }
          r.audio = audioRef.current;
          r.render(l.scene, l.t, l.fields, scale, l.clock);
          content.setChildIndex(r.root, Math.min(i, content.children.length - 1));
        });
        for (const [k, r] of renderers)
          if (!seen.has(k)) {
            r.destroy();
            renderers.delete(k);
          }
      });
    })();
    return () => {
      disposed = true;
      try {
        for (const r of renderers.values()) r.destroy();
        app.destroy(true);
      } catch {
        /* pas encore initialisé */
      }
    };
  }, [width, height]);

  return <div className={`monitor-host ${height > width ? 'vertical' : ''}`} ref={host} />;
}
