import type { Project, ProjectFont } from '../model/types';
import { mediaUrl } from './media';

// Polices du projet : chargées à la volée (éditeur, moniteurs et page de sortie OBS / vMix),
// et détection des polices introuvables sur l'ordinateur.

const loaded = new Map<string, 'loading' | 'ok'>();
const retries = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;

/** Augmente quand une police finit de charger : les textes doivent alors être redessinés. */
export function fontsVersion() {
  return version;
}

export function onFontsChange(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Charge les polices du projet qui ne le sont pas encore. Sans risque si appelé souvent. */
export function syncFonts(fonts: ProjectFont[] | undefined) {
  for (const f of fonts ?? []) {
    const url = mediaUrl(f);
    if (!url) continue;
    const key = `${f.family}|${url}`;
    if (loaded.has(key)) continue;
    loaded.set(key, 'loading');
    // Une plage de graisses : la police s'affiche telle qu'elle est dessinée, sans faux gras.
    const face = new FontFace(f.family, `url("${url}")`, { weight: '100 900' });
    face
      .load()
      .then(() => {
        document.fonts.add(face);
        loaded.set(key, 'ok');
        version++;
        listeners.forEach((l) => l());
      })
      // Le serveur n'autorise peut-être pas encore le fichier : on réessaie quelques fois.
      .catch(() => {
        const n = (retries.get(key) ?? 0) + 1;
        retries.set(key, n);
        setTimeout(() => {
          loaded.delete(key);
          if (n < 6) syncFonts([f]);
        }, 800);
      });
  }
}

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-monospace', 'ui-sans-serif', 'ui-serif', 'emoji', 'math']);

/** Première police demandée par un calque texte (« "Montserrat", Inter, sans-serif » → Montserrat). */
export function primaryFamily(stack: string): string {
  return (stack.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
}

/** Valeur CSS à mettre dans un calque pour une famille donnée, avec Inter en secours. */
export function familyStack(family: string): string {
  return `"${family.replace(/"/g, '')}", Inter, sans-serif`;
}

let ctx: CanvasRenderingContext2D | null = null;

/** La police est-elle utilisable ici (installée sur l'ordinateur ou chargée par l'application) ? */
export function fontAvailable(family: string): boolean {
  if (!family || GENERIC.has(family.toLowerCase())) return true;
  for (const f of document.fonts) if (f.family.replace(/["']/g, '') === family && f.status === 'loaded') return true;
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return true;
  // Méthode classique : si le texte a la même largeur qu'avec les polices génériques, la police n'existe pas.
  const sample = 'mmmmmmmmmmlli WQ@#0123';
  for (const base of ['monospace', 'serif', 'sans-serif']) {
    ctx.font = `72px ${base}`;
    const w0 = ctx.measureText(sample).width;
    ctx.font = `72px "${family}", ${base}`;
    if (ctx.measureText(sample).width !== w0) return true;
  }
  return false;
}

/** Polices utilisées par les textes du projet mais absentes de cet ordinateur et du projet. */
export function missingFonts(project: Project): { family: string; layers: string[] }[] {
  const embedded = new Set((project.fonts ?? []).map((f) => f.family));
  const out = new Map<string, Set<string>>();
  for (const sc of project.scenes)
    for (const l of sc.layers) {
      if (l.kind !== 'text') continue;
      const fam = primaryFamily(l.fontFamily);
      if (embedded.has(fam) || fontAvailable(fam)) continue;
      if (!out.has(fam)) out.set(fam, new Set());
      out.get(fam)!.add(`${sc.name} › ${l.name}`);
    }
  return [...out].map(([family, layers]) => ({ family, layers: [...layers] }));
}

/** Nom de famille lisible à partir d'un nom de fichier (« Montserrat-ExtraBold.ttf » → « Montserrat ExtraBold »). */
export function familyFromFile(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Police';
}

export const FONT_EXT = /\.(ttf|otf|woff2?)$/i;
