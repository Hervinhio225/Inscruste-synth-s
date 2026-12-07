// Page « Antenne » : affichée par OBS / vMix (source navigateur) ou par la fenêtre du second écran.
// Elle reçoit le projet et l'état du direct en WebSocket depuis l'application.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/inter/900.css';
import { Application, Container, Graphics } from 'pixi.js';
import type { Project } from '../model/types';
import { SceneRenderer } from '../render/SceneRenderer';
import { setMediaBase } from '../render/media';
import { syncFonts } from '../render/fonts';
import { setTextVars } from '../render/textVars';
import type { LiveInstance } from '../sequence/playout';

const params = new URLSearchParams(location.search);
const bg = params.get('bg') ?? 'transparent';
const BG: Record<string, number> = { black: 0x000000, green: 0x00b140, blue: 0x0047bb };
const W = Number(params.get('w') ?? 1920);
const H = Number(params.get('h') ?? 1080);
const port = params.get('port') ?? (location.port && location.port !== '5173' ? location.port : '5250');
setMediaBase(`http://${location.hostname || 'localhost'}:${port}`);
const wsUrl = params.get('ws') ?? `ws://${location.hostname || 'localhost'}:${port}/ws`;

let project: Project | null = null;
let live: LiveInstance[] = [];
const stateEl = document.getElementById('state')!;

function connect() {
  const ws = new WebSocket(wsUrl);
  ws.onopen = () => stateEl.classList.remove('show');
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'project') {
      project = msg.project;
      syncFonts(project?.fonts);
    }
    else if (msg.type === 'live') live = msg.live;
    else if (msg.type === 'vars') setTextVars(msg.vars || {});
  };
  ws.onclose = () => {
    // Pas d'application en face : on retente sans rien afficher à l'antenne.
    live = [];
    stateEl.textContent = 'Incruste : en attente de l’application…';
    stateEl.classList.toggle('show', bg !== 'transparent');
    setTimeout(connect, 1000);
  };
}

(async () => {
  await Promise.all(['400', '500', '700', '800', '900'].map((w) => document.fonts.load(`${w} 32px Inter`))).catch(() => undefined);
  const app = new Application();
  await app.init({ preference: 'webgl',
    resizeTo: window,
    backgroundAlpha: bg === 'transparent' ? 0 : 1,
    background: BG[bg] ?? 0x000000,
    antialias: true,
    premultipliedAlpha: true,
  });
  document.body.appendChild(app.canvas);
  const world = new Container();
  const content = new Container();
  const clip = new Graphics().rect(0, 0, W, H).fill(0xffffff);
  world.addChild(content, clip);
  content.mask = clip;
  app.stage.addChild(world);
  const renderers = new Map<string, SceneRenderer>();

  app.ticker.add(() => {
    const scale = Math.min(app.screen.width / W, app.screen.height / H);
    world.scale.set(scale);
    world.position.set((app.screen.width - W * scale) / 2, (app.screen.height - H * scale) / 2);
    const seen = new Set<string>();
    if (project) {
      const sorted = [...live].sort((a, b) => a.channel - b.channel);
      sorted.forEach((l, i) => {
        const sc = project!.scenes.find((s) => s.id === l.sceneId);
        if (!sc) return;
        seen.add(l.key);
        let r = renderers.get(l.key);
        if (!r) {
          r = new SceneRenderer({ audio: params.get('audio') !== '0' });
          renderers.set(l.key, r);
          content.addChild(r.root);
        }
        r.render(sc, Math.max(0, l.t), l.fields, scale, l.elapsed);
        content.setChildIndex(r.root, Math.min(i, content.children.length - 1));
      });
    }
    for (const [k, r] of renderers)
      if (!seen.has(k)) {
        r.destroy();
        renderers.delete(k);
      }
  });
  connect();
})();
