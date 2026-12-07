// Moteur de la logique visuelle : fait circuler les messages le long des câbles.
// Chaque nœud reçoit un message sur une entrée et en envoie sur ses sorties (modèle « push »).
import { create } from 'zustand';
import type { LogicGraph, LogicNode, Project, RundownItem } from '../model/types';
import { setTextVars } from '../render/textVars';
import { usePlayout } from '../sequence/playout';
import { useStore } from '../store';
import { nodeDef } from './nodes';
import { makeComment, makeReaction, nextDelay, type SocialComment, type SocialReaction } from './simulator';

export interface LogEntry {
  id: number;
  at: number;
  node: string;
  title: string;
  port: string;
  text: string;
  level: 'info' | 'error' | 'action';
}

export interface ModerationEntry {
  id: string;
  nodeId: string;
  graphId: string;
  value: unknown;
  at: number;
}

interface LogicState {
  running: boolean;
  log: LogEntry[];
  /** Dernière valeur passée sur chaque câble (débogueur). */
  wires: Record<string, { v: string; at: number }>;
  status: Record<string, string>;
  moderation: ModerationEntry[];
  vars: Record<string, string>;
  /** Derniers commentaires reçus (aperçu façon direct). */
  feed: SocialComment[];
  reactions: Record<string, number>;
}

export const useLogic = create<LogicState>(() => ({
  running: false,
  log: [],
  wires: {},
  status: {},
  moderation: [],
  vars: {},
  feed: [],
  reactions: {},
}));

// ---- Outils sur les valeurs

export function getPath(v: unknown, path: string): unknown {
  if (!path) return v;
  let cur: unknown = v;
  for (const k of path.split('.')) {
    if (cur == null) return undefined;
    cur = (cur as Record<string, unknown>)[k.trim()];
  }
  return cur;
}

export function show(v: unknown, max = 60): string {
  let s: string;
  if (v === undefined) s = '∅';
  else if (typeof v === 'string') s = `« ${v} »`;
  else if (typeof v === 'number' || typeof v === 'boolean') s = String(v);
  else if (v && typeof v === 'object' && 'author' in v && 'text' in v) s = `${(v as SocialComment).author} : ${(v as SocialComment).text}`;
  else
    try {
      s = JSON.stringify(v);
    } catch {
      s = String(v);
    }
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function str(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'object') {
    if ('text' in (v as object)) return String((v as SocialComment).text);
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Modèle de texte : {champ} = partie de la donnée, {value} = la valeur, {{variable}} laissé pour le rendu. */
export function fillTemplate(tpl: string, v: unknown): string {
  return tpl.replace(/(?<!\{)\{([^{}]+)\}(?!\})/g, (_m, k: string) => {
    // {champ|80} tronque à 80 caractères, {champ|maj} met en majuscules.
    const [key, ...pipes] = k.split('|').map((x) => x.trim());
    let out = key === 'value' ? str(v) : str(getPath(v, key) ?? '');
    for (const p of pipes) {
      const n = parseInt(p, 10);
      if (n > 0 && out.length > n) out = `${out.slice(0, n - 1).trimEnd()}…`;
      else if (p === 'maj') out = out.toLocaleUpperCase('fr');
      else if (p === 'min') out = out.toLocaleLowerCase('fr');
    }
    return out;
  });
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function clockText(d: Date, fmt: string) {
  if (fmt === 'HH:mm') return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (fmt === 'HH h mm') return `${d.getHours()} h ${pad(d.getMinutes())}`;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function duration(s: number) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

function parseCsv(text: string) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const split = (l: string) => {
    const out: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') {
        if (q && l[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if (c === sep && !q) {
        out.push(cur);
        cur = '';
      } else cur += c;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  };
  const head = split(lines[0]);
  return lines.slice(1).map((l) => {
    const cells = split(l);
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  });
}

// ---- Comptes (réglages de l'ordinateur, jamais dans le projet)

export interface FacebookAccount {
  pageId: string;
  token: string;
}

export function facebookAccount(): FacebookAccount {
  try {
    return { pageId: '', token: '', ...JSON.parse(localStorage.getItem('incruste.facebook') || '{}') };
  } catch {
    return { pageId: '', token: '' };
  }
}

export function saveFacebookAccount(a: FacebookAccount) {
  localStorage.setItem('incruste.facebook', JSON.stringify(a));
}

// ---- Instances de nœuds

interface Ctx {
  node: LogicNode;
  graph: LogicGraph;
  emit: (port: string, v: unknown) => void;
  status: (s: string) => void;
  log: (text: string, level?: LogEntry['level']) => void;
  every: (ms: number, fn: () => void) => void;
  later: (ms: number, fn: () => void) => void;
}

interface Instance {
  sig: string;
  graphId: string;
  input?: (port: string, v: unknown) => void;
  dispose: () => void;
  // Nœuds qui réagissent à des événements du moteur
  onVar?: (name: string, value: string) => void;
  onKey?: (key: string) => void;
  fire?: () => void;
  inject?: (c: SocialComment) => void;
}

function findItem(id: unknown): { item: RundownItem; project: Project } | null {
  const project = useStore.getState().project;
  const item = project.rundown.find((r) => r.id === id);
  return item ? { item, project } : null;
}

function takeItem(item: RundownItem, fields?: Record<string, string>) {
  const sc = useStore.getState().project.scenes.find((s) => s.id === item.sceneId);
  if (sc) usePlayout.getState().take(fields ? { ...item, fields } : item, sc);
}

const socialHandlers = new Map<string, (ev: { type: string; data?: unknown; text?: string }) => void>();
let socialListening = false;

function listenSocial() {
  if (socialListening || !window.incruste?.logic) return;
  socialListening = true;
  window.incruste.logic.onSocialEvent((id, ev) => socialHandlers.get(id)?.(ev));
}

function makeInstance(ctx: Ctx, engine: Engine): Omit<Instance, 'sig' | 'graphId'> {
  const p = ctx.node.params;
  const timers: number[] = [];
  const intervals: number[] = [];
  const base = {
    dispose: () => {
      timers.forEach(clearTimeout);
      intervals.forEach(clearInterval);
    },
  };
  ctx.every = (ms, fn) => intervals.push(window.setInterval(fn, ms));
  ctx.later = (ms, fn) => timers.push(window.setTimeout(fn, ms));

  switch (ctx.node.type) {
    case 'start':
      ctx.later(0, () => ctx.emit('out', true));
      return base;
    case 'button':
      return { ...base, fire: () => ctx.emit('out', p.value === '' ? true : p.value) };
    case 'timer': {
      let n = 0;
      ctx.every(Math.max(100, num(p.every) * 1000), () => ctx.emit('out', ++n));
      return base;
    }
    case 'clock': {
      const tick = () => ctx.emit('out', clockText(new Date(), String(p.format)));
      ctx.later(0, tick);
      ctx.every(1000, tick);
      return base;
    }
    case 'schedule': {
      let last = '';
      ctx.every(1000, () => {
        const d = new Date();
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (hm === String(p.time).trim() && last !== hm) ctx.emit('out', hm);
        last = hm;
      });
      ctx.status(`prochain : ${p.time}`);
      return base;
    }
    case 'key':
      return { ...base, onKey: (k) => k.toLowerCase() === String(p.key).toLowerCase() && ctx.emit('out', k) };
    case 'onAir': {
      const isOn = () => usePlayout.getState().live.some((l) => l.itemId === p.item && l.phase !== 'out');
      let was = isOn();
      const unsub = usePlayout.subscribe(() => {
        const now = isOn();
        if (now !== was) {
          const label = useStore.getState().project.rundown.find((r) => r.id === p.item)?.label ?? '';
          ctx.emit(now ? 'in' : 'out', label);
        }
        was = now;
      });
      return {
        dispose: () => {
          base.dispose();
          unsub();
        },
      };
    }
    case 'fbComments':
    case 'fbReactions': {
      const reactions = ctx.node.type === 'fbReactions';
      const total: Record<string, number> = {};
      const onComment = (c: SocialComment) => {
        engine.pushFeed(c);
        ctx.emit('out', c);
      };
      const onReaction = (r: SocialReaction) => {
        engine.setReactions(r.total);
        ctx.emit('out', r);
        ctx.emit('total', r.total);
      };
      if (p.mode === 'real') {
        const api = window.incruste?.logic;
        const acc = facebookAccount();
        if (!api) ctx.status('Réel : seulement dans l’application de bureau');
        else if (!acc.token) ctx.status('Réel : renseigne la Page et le jeton (Comptes)');
        else {
          listenSocial();
          const id = `${ctx.node.id}`;
          socialHandlers.set(id, (ev) => {
            if (ev.type === 'comment') onComment(ev.data as SocialComment);
            else if (ev.type === 'reaction') onReaction(ev.data as SocialReaction);
            else if (ev.type === 'status') ctx.status(String(ev.text));
            else if (ev.type === 'error') {
              ctx.status(`Erreur : ${ev.text}`);
              ctx.log(String(ev.text), 'error');
            }
          });
          ctx.status('Connexion…');
          api.socialStart(id, { liveId: String(p.liveId || ''), pageId: acc.pageId, token: acc.token, kind: reactions ? 'reactions' : 'comments' });
          return {
            dispose: () => {
              base.dispose();
              api.socialStop(id);
              socialHandlers.delete(id);
            },
          };
        }
        return base;
      }
      // Simulation
      let stopped = false;
      const loop = () => {
        if (stopped) return;
        if (reactions) onReaction(makeReaction(total));
        else onComment(makeComment(!!p.edge));
        ctx.later(reactions ? nextDelay(String(p.rate)) / 3 : nextDelay(String(p.rate)), loop);
      };
      ctx.later(600, loop);
      ctx.status(`Simulation · ${{ calm: 'calme', normal: 'normal', flood: 'avalanche' }[String(p.rate)] ?? 'normal'}`);
      return {
        dispose: () => {
          stopped = true;
          base.dispose();
        },
        inject: (c) => (reactions ? undefined : onComment(c)),
        fire: () => (reactions ? onReaction(makeReaction(total)) : onComment(makeComment(!!p.edge))),
      };
    }
    case 'file': {
      let since = 0;
      const api = window.incruste?.logic;
      const path = String(p.path || '');
      if (!api || !path) {
        ctx.status(path ? 'Fichiers : application de bureau' : 'Choisis un fichier');
        return base;
      }
      const read = async () => {
        const r = await api.readFile(path, since);
        if (r.error) return ctx.status(`Erreur : ${r.error}`);
        if (r.unchanged || r.text == null) return;
        since = r.mtime ?? 0;
        const fmt = p.format === 'auto' ? (/\.csv$|\.tsv$/i.test(path) ? 'csv' : /\.json$/i.test(path) ? 'json' : 'text') : String(p.format);
        let v: unknown = r.text;
        try {
          if (fmt === 'csv') v = parseCsv(r.text);
          else if (fmt === 'json') v = JSON.parse(r.text);
        } catch (e) {
          return ctx.status(`Fichier illisible : ${(e as Error).message}`);
        }
        ctx.status(`lu à ${clockText(new Date(), 'HH:mm:ss')}${Array.isArray(v) ? ` · ${v.length} lignes` : ''}`);
        ctx.emit('out', v);
      };
      ctx.later(0, read);
      ctx.every(Math.max(500, num(p.every) * 1000), read);
      return base;
    }

    case 'value':
      return { ...base, input: () => ctx.emit('out', p.value) };
    case 'varGet':
      return {
        ...base,
        input: () => ctx.emit('out', engine.getVar(String(p.name))),
        onVar: (name, value) => name === p.name && ctx.emit('out', value),
      };
    case 'varSet':
      return {
        ...base,
        input: (_port, v) => {
          const name = String(p.name);
          if (!name) return ctx.status('Choisis une variable');
          const cur = engine.getVar(name);
          let next: string;
          if (p.op === 'add') next = String(num(cur) + num(v));
          else if (p.op === 'inc') next = String(num(cur) + 1);
          else if (p.op === 'append') next = cur + str(v);
          else next = str(v);
          engine.setVar(name, next);
          ctx.status(`= ${next.slice(0, 30)}`);
          ctx.emit('out', next);
        },
      };
    case 'field':
      return { ...base, input: (_port, v) => ctx.emit('out', getPath(v, String(p.path))) };
    case 'counter': {
      let n = num(p.start);
      ctx.status(`= ${n}`);
      return {
        ...base,
        input: (port) => {
          n = port === 'reset' ? num(p.start) : n + 1;
          ctx.status(`= ${n}`);
          ctx.emit('out', n);
        },
      };
    }

    case 'compare':
      return {
        ...base,
        input: (_port, v) => {
          const a = getPath(v, String(p.path ?? ''));
          const b = String(p.operand ?? '');
          const sa = str(a).toLowerCase();
          const sb = b.toLowerCase();
          const numeric = sa.trim() !== '' && sb.trim() !== '' && !isNaN(num(sa)) && !isNaN(Number(sb.replace(',', '.')));
          let ok = false;
          switch (p.op) {
            case 'eq':
              ok = numeric ? num(a) === num(b) : sa === sb;
              break;
            case 'ne':
              ok = numeric ? num(a) !== num(b) : sa !== sb;
              break;
            case 'gt':
              ok = num(a) > num(b);
              break;
            case 'lt':
              ok = num(a) < num(b);
              break;
            case 'contains':
              ok = sa.includes(sb);
              break;
            case 'starts':
              ok = sa.startsWith(sb);
              break;
            case 'empty':
              ok = sa.trim() === '';
              break;
          }
          ctx.emit(ok ? 'yes' : 'no', v);
        },
      };
    case 'keywords': {
      const words = String(p.words)
        .split(/[,\n]/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return {
        ...base,
        input: (_port, v) => {
          const t = norm(str(getPath(v, String(p.path || '')) ?? ''));
          const hit = words.some((w) => t.includes(norm(w)));
          const keep = p.mode === 'any' ? hit : !hit;
          ctx.emit(keep ? 'yes' : 'no', v);
        },
      };
    }
    case 'author': {
      const names = String(p.names)
        .split(/[,\n]/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      return {
        ...base,
        input: (_port, v) => {
          const a = str(getPath(v, 'author') ?? '').toLowerCase();
          const listed = names.includes(a);
          ctx.emit((p.mode === 'only' ? listed : !listed) ? 'yes' : 'no', v);
        },
      };
    }
    case 'gate': {
      let open = !!p.open;
      ctx.status(open ? 'ouverte' : 'fermée');
      return {
        ...base,
        input: (port, v) => {
          if (port === 'open' || port === 'close') {
            open = port === 'open';
            ctx.status(open ? 'ouverte' : 'fermée');
          } else if (open) ctx.emit('out', v);
        },
      };
    }

    case 'text':
      return {
        ...base,
        input: (_port, v) => {
          const s = str(v);
          let r: string;
          switch (p.op) {
            case 'upper':
              r = s.toLocaleUpperCase('fr');
              break;
            case 'lower':
              r = s.toLocaleLowerCase('fr');
              break;
            case 'capitalize':
              r = s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);
              break;
            case 'truncate': {
              const max = Math.max(1, num(p.max));
              r = s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
              break;
            }
            case 'replace':
              r = p.find ? s.split(String(p.find)).join(String(p.with ?? '')) : s;
              break;
            case 'trim':
              r = s.trim().replace(/\s+/g, ' ');
              break;
            default:
              r = fillTemplate(String(p.template ?? ''), v);
          }
          ctx.emit('out', r);
        },
      };
    case 'math':
      return {
        ...base,
        input: (_port, v) => {
          const a = num(v);
          const b = num(p.operand);
          const r = { add: a + b, sub: a - b, mul: a * b, div: b ? a / b : 0, pct: (a * b) / 100, round: a }[String(p.op)] ?? a;
          const f = 10 ** Math.max(0, Math.round(num(p.decimals)));
          ctx.emit('out', Math.round(r * f) / f);
        },
      };
    case 'number':
      return {
        ...base,
        input: (_port, v) => {
          const d = Math.max(0, Math.round(num(p.decimals)));
          const s = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(num(v));
          ctx.emit('out', `${p.prefix ?? ''}${s}${p.suffix ?? ''}`);
        },
      };
    case 'date':
      return {
        ...base,
        input: (_port, v) => {
          const t = typeof v === 'number' && v > 1e11 ? v : typeof v === 'string' && !isNaN(Date.parse(v)) ? Date.parse(v) : (v as SocialComment)?.time ?? Date.now();
          const d = new Date(t);
          let r: string;
          switch (p.format) {
            case 'long':
              r = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
              break;
            case 'short':
              r = d.toLocaleDateString('fr-FR');
              break;
            case 'datetime':
              r = `${d.toLocaleDateString('fr-FR')} ${clockText(d, 'HH:mm')}`;
              break;
            case 'ago': {
              const s = Math.max(0, (Date.now() - t) / 1000);
              r = s < 60 ? 'à l’instant' : s < 3600 ? `il y a ${Math.floor(s / 60)} min` : `il y a ${Math.floor(s / 3600)} h`;
              break;
            }
            default:
              r = clockText(d, 'HH:mm');
          }
          ctx.emit('out', r);
        },
      };

    case 'queue': {
      const items: unknown[] = [];
      let last = 0;
      const every = num(p.every) * 1000;
      const st = () => ctx.status(`${items.length} en attente`);
      const release = () => {
        if (!items.length) return;
        last = performance.now();
        ctx.emit('out', items.shift());
        st();
        if (!items.length) ctx.emit('empty', true);
      };
      if (every > 0) ctx.every(200, () => performance.now() - last >= every && release());
      st();
      return {
        ...base,
        input: (port, v) => {
          if (port === 'next') release();
          else if (port === 'clear') {
            items.length = 0;
            st();
          } else {
            if (items.length >= Math.max(1, num(p.max))) items.shift();
            items.push(v);
            st();
            if (every > 0 && performance.now() - last >= every) release();
          }
        },
      };
    }
    case 'moderation':
      return {
        ...base,
        input: (_port, v) => {
          if (p.auto) ctx.emit('out', v);
          else engine.addModeration(ctx.graph.id, ctx.node.id, v);
        },
      };
    case 'delay':
      return { ...base, input: (_port, v) => ctx.later(num(p.seconds) * 1000, () => ctx.emit('out', v)) };
    case 'countdown': {
      let end = 0;
      let iv = 0;
      const stop = () => {
        clearInterval(iv);
        iv = 0;
      };
      const tick = () => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        ctx.emit('out', duration(left));
        ctx.status(duration(left));
        if (left <= 0) {
          stop();
          ctx.emit('end', true);
        }
      };
      ctx.status(duration(num(p.seconds)));
      return {
        dispose: () => {
          stop();
          base.dispose();
        },
        input: (port) => {
          if (port === 'stop') return stop();
          stop();
          end = Date.now() + num(p.seconds) * 1000;
          tick();
          iv = window.setInterval(tick, 1000);
        },
      };
    }
    case 'stopwatch': {
      let acc = 0;
      let since = 0;
      let iv = 0;
      const now = () => acc + (since ? (Date.now() - since) / 1000 : 0);
      const tick = () => {
        ctx.emit('out', duration(now()));
        ctx.status(duration(now()));
      };
      ctx.status('00:00');
      return {
        dispose: () => {
          clearInterval(iv);
          base.dispose();
        },
        input: (port) => {
          if (port === 'start' && !since) {
            since = Date.now();
            iv = window.setInterval(tick, 1000);
          } else if (port === 'stop' && since) {
            acc = now();
            since = 0;
            clearInterval(iv);
          } else if (port === 'reset') {
            acc = 0;
            if (since) since = Date.now();
          }
          tick();
        },
      };
    }

    case 'show':
      return {
        ...base,
        input: (_port, v) => {
          const f = findItem(p.item);
          if (!f) return ctx.status('Choisis un élément du conducteur');
          const map = (p.fields ?? {}) as Record<string, string>;
          const fields = { ...f.item.fields };
          for (const [layerId, tpl] of Object.entries(map)) if (tpl) fields[layerId] = fillTemplate(tpl, v);
          const pl = usePlayout.getState();
          if (p.take) takeItem(f.item, fields);
          else if (pl.live.some((l) => l.itemId === f.item.id && l.phase !== 'out')) pl.updateFields(f.item.id, fields);
          else useStore.getState().updateRundownItem(f.item.id, { fields });
          ctx.log(`${f.item.label} ← ${Object.values(map).filter(Boolean).map((t) => fillTemplate(t, v)).join(' · ').slice(0, 80)}`, 'action');
          ctx.emit('out', v);
        },
      };
    case 'take':
      return {
        ...base,
        input: () => {
          const f = findItem(p.item);
          if (!f) return ctx.status('Choisis un élément du conducteur');
          takeItem(f.item);
          ctx.log(`Antenne : ${f.item.label}`, 'action');
        },
      };
    case 'takeOut':
      return {
        ...base,
        input: () => {
          const f = findItem(p.item);
          if (!f) return ctx.status('Choisis un élément du conducteur');
          usePlayout.getState().takeOut(f.item.id);
          ctx.log(`Retiré : ${f.item.label}`, 'action');
        },
      };
    case 'log':
      return { ...base, input: (_port, v) => ctx.log(`${p.label ? `${p.label} : ` : ''}${show(v, 200)}`) };
  }
  return base;
}

// ---- Moteur

const MAX_STEPS = 2000;

class Engine {
  private instances = new Map<string, Instance>();
  private queue: { graphId: string; node: string; port: string; v: unknown }[] = [];
  private draining = false;
  private buf = { log: [] as LogEntry[], wires: {} as Record<string, { v: string; at: number }>, status: {} as Record<string, string>, dirty: false };
  private logId = 0;
  private vars: Record<string, string> = {};
  private unsubs: (() => void)[] = [];

  constructor() {
    window.setInterval(() => this.flush(), 120);
    // Valeurs de départ des variables, aussi quand la logique est arrêtée.
    this.resetVars();
    useStore.subscribe((s, prev) => {
      if (s.project.variables !== prev.project.variables && !useLogic.getState().running) this.resetVars();
      if (s.project !== prev.project && useLogic.getState().running) this.sync();
    });
  }

  private resetVars() {
    const v: Record<string, string> = {};
    for (const x of useStore.getState().project.variables ?? []) v[x.name] = x.value;
    this.vars = v;
    this.publishVars();
  }

  private publishVars() {
    setTextVars({ ...this.vars });
    useLogic.setState({ vars: { ...this.vars } });
    window.incruste?.output.sendVars?.({ ...this.vars });
  }

  getVar(name: string) {
    return this.vars[name] ?? '';
  }

  setVar(name: string, value: string) {
    if (this.vars[name] === value) return;
    this.vars[name] = value;
    this.publishVars();
    for (const inst of this.instances.values()) inst.onVar?.(name, value);
  }

  pushFeed(c: SocialComment) {
    useLogic.setState((s) => ({ feed: [...s.feed.slice(-29), c] }));
  }

  setReactions(total: Record<string, number>) {
    useLogic.setState({ reactions: total });
  }

  addModeration(graphId: string, nodeId: string, value: unknown) {
    useLogic.setState((s) => ({ moderation: [...s.moderation.slice(-199), { id: `m${++this.logId}`, graphId, nodeId, value, at: Date.now() }] }));
  }

  moderate(id: string, ok: boolean) {
    const e = useLogic.getState().moderation.find((m) => m.id === id);
    if (!e) return;
    useLogic.setState((s) => ({ moderation: s.moderation.filter((m) => m.id !== id) }));
    if (useLogic.getState().running) this.emit(e.graphId, e.nodeId, ok ? 'out' : 'no', e.value);
  }

  private graphs(): LogicGraph[] {
    return (useStore.getState().project.logic ?? []).filter((g) => g.enabled);
  }

  start() {
    if (useLogic.getState().running) return;
    this.resetVars();
    useLogic.setState({ running: true, log: [], wires: {}, status: {}, moderation: [], feed: [], reactions: {} });
    this.buf = { log: [], wires: {}, status: {}, dirty: false };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      for (const inst of this.instances.values()) inst.onKey?.(e.key);
    };
    window.addEventListener('keydown', onKey);
    this.unsubs.push(() => window.removeEventListener('keydown', onKey));
    this.log('', 'Logique', '', 'Logique démarrée');
    this.sync();
  }

  stop() {
    if (!useLogic.getState().running) return;
    for (const inst of this.instances.values()) inst.dispose();
    this.instances.clear();
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.queue = [];
    this.log('', 'Logique', '', 'Logique arrêtée');
    this.flush();
    useLogic.setState({ running: false, status: {} });
  }

  /** Crée, recrée ou supprime les instances pour suivre les graphes du projet. */
  private sync() {
    const seen = new Set<string>();
    for (const g of this.graphs())
      for (const n of g.nodes) {
        seen.add(n.id);
        const sig = `${g.id}|${n.type}|${JSON.stringify(n.params)}`;
        const cur = this.instances.get(n.id);
        if (cur && cur.sig === sig) continue;
        cur?.dispose();
        const ctx: Ctx = {
          node: n,
          graph: g,
          emit: (port, v) => this.emit(g.id, n.id, port, v),
          status: (s) => {
            this.buf.status[n.id] = s;
            this.buf.dirty = true;
          },
          log: (text, level = 'info') => this.log(n.id, n.title || nodeDef(n.type)?.label || n.type, '', text, level),
          every: () => undefined,
          later: () => undefined,
        };
        try {
          this.instances.set(n.id, { sig, graphId: g.id, ...makeInstance(ctx, this) });
        } catch (e) {
          this.log(n.id, n.type, '', `Erreur : ${(e as Error).message}`, 'error');
        }
      }
    for (const [id, inst] of this.instances)
      if (!seen.has(id)) {
        inst.dispose();
        this.instances.delete(id);
      }
  }

  /** Envoie une valeur sur une sortie : elle suit tous les câbles branchés. */
  emit(graphId: string, node: string, port: string, v: unknown) {
    this.queue.push({ graphId, node, port, v });
    if (this.draining) return;
    this.draining = true;
    let steps = 0;
    try {
      while (this.queue.length) {
        if (++steps > MAX_STEPS) {
          this.queue = [];
          this.log(node, 'Logique', '', 'Boucle infinie détectée : messages arrêtés', 'error');
          break;
        }
        const m = this.queue.shift()!;
        const g = (useStore.getState().project.logic ?? []).find((x) => x.id === m.graphId);
        if (!g) continue;
        const src = g.nodes.find((n) => n.id === m.node);
        const def = src && nodeDef(src.type);
        const portLabel = def?.outputs.find((o) => o.id === m.port)?.label ?? m.port;
        const wires = g.wires.filter((w) => w.from.node === m.node && w.from.port === m.port);
        const shown = show(m.v);
        this.log(m.node, src?.title || def?.label || '', portLabel, shown);
        for (const w of wires) {
          this.buf.wires[w.id] = { v: shown, at: performance.now() };
          this.buf.dirty = true;
          const target = this.instances.get(w.to.node);
          try {
            target?.input?.(w.to.port, m.v);
          } catch (e) {
            this.log(w.to.node, '', '', `Erreur : ${(e as Error).message}`, 'error');
          }
        }
      }
    } finally {
      this.draining = false;
    }
  }

  fire(nodeId: string) {
    this.instances.get(nodeId)?.fire?.();
  }

  inject(nodeId: string, c: SocialComment) {
    this.instances.get(nodeId)?.inject?.(c);
  }

  private log(node: string, title: string, port: string, text: string, level: LogEntry['level'] = 'info') {
    this.buf.log.push({ id: ++this.logId, at: Date.now(), node, title, port, text, level });
    this.buf.dirty = true;
  }

  private flush() {
    if (!this.buf.dirty) return;
    const { log, wires, status } = this.buf;
    this.buf = { log: [], wires: {}, status: {}, dirty: false };
    useLogic.setState((s) => ({
      log: log.length ? [...s.log, ...log].slice(-400) : s.log,
      wires: Object.keys(wires).length ? { ...s.wires, ...wires } : s.wires,
      status: Object.keys(status).length ? { ...s.status, ...status } : s.status,
    }));
  }
}

let engine: Engine | null = null;

export function logicEngine() {
  engine ??= new Engine();
  return engine;
}

export { makeComment };
