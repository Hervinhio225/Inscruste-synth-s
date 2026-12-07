import { create } from 'zustand';
import { uid } from '../model/anim';
import type { LogicGraph, LogicMacro, LogicNode, LogicWire, Project } from '../model/types';
import { useStore } from '../store';
import { defaultParams, nodeDef } from './nodes';

// État de l'écran Logique (non enregistré dans le projet).
interface LogicUI {
  graphId: string | null;
  selected: string[];
  wire: string | null;
  debug: boolean;
  bottom: 'log' | 'moderation';
}

export const useLogicUI = create<LogicUI>(() => ({ graphId: null, selected: [], wire: null, debug: true, bottom: 'log' }));

const mutate = (fn: (p: Project) => void, coalesce?: string) => useStore.getState().mutate(fn, coalesce);

export function graphOf(p: Project, id: string | null): LogicGraph | undefined {
  return (p.logic ?? []).find((g) => g.id === id) ?? p.logic?.[0];
}

export function currentGraph(): LogicGraph | undefined {
  return graphOf(useStore.getState().project, useLogicUI.getState().graphId);
}

export function addGraph(name = 'Nouvelle logique') {
  const g: LogicGraph = { id: uid('g'), name, enabled: true, nodes: [], wires: [] };
  mutate((p) => {
    p.logic = [...(p.logic ?? []), g];
  });
  useLogicUI.setState({ graphId: g.id, selected: [], wire: null });
  return g.id;
}

export function updateGraph(id: string, patch: Partial<LogicGraph>, coalesce?: string) {
  mutate((p) => {
    const g = p.logic?.find((x) => x.id === id);
    if (g) Object.assign(g, patch);
  }, coalesce);
}

export function deleteGraph(id: string) {
  mutate((p) => {
    p.logic = (p.logic ?? []).filter((g) => g.id !== id);
  });
  useLogicUI.setState({ graphId: null, selected: [], wire: null });
}

function withGraph(fn: (g: LogicGraph) => void, coalesce?: string) {
  const id = currentGraph()?.id ?? addGraph('Logique');
  mutate((p) => {
    const g = p.logic?.find((x) => x.id === id);
    if (g) fn(g);
  }, coalesce);
}

export function addNode(type: string, x: number, y: number, params?: Record<string, unknown>) {
  const def = nodeDef(type);
  if (!def) return;
  const n: LogicNode = { id: uid('n'), type, x: Math.round(x), y: Math.round(y), params: { ...defaultParams(def), ...params } };
  withGraph((g) => g.nodes.push(n));
  useLogicUI.setState({ selected: [n.id], wire: null });
  return n.id;
}

export function moveNodes(ids: string[], dx: number, dy: number, coalesce: string) {
  withGraph((g) => {
    for (const n of g.nodes)
      if (ids.includes(n.id)) {
        n.x = Math.round(n.x + dx);
        n.y = Math.round(n.y + dy);
      }
  }, coalesce);
}

export function updateNode(id: string, patch: Partial<LogicNode>, coalesce?: string) {
  withGraph((g) => {
    const n = g.nodes.find((x) => x.id === id);
    if (n) Object.assign(n, patch);
  }, coalesce);
}

export function updateParams(id: string, patch: Record<string, unknown>, coalesce?: string) {
  withGraph((g) => {
    const n = g.nodes.find((x) => x.id === id);
    if (n) n.params = { ...n.params, ...patch };
  }, coalesce);
}

export function deleteSelection() {
  const { selected, wire } = useLogicUI.getState();
  if (!selected.length && !wire) return;
  withGraph((g) => {
    g.nodes = g.nodes.filter((n) => !selected.includes(n.id));
    g.wires = g.wires.filter((w) => w.id !== wire && !selected.includes(w.from.node) && !selected.includes(w.to.node));
  });
  useLogicUI.setState({ selected: [], wire: null });
}

export function addWire(from: LogicWire['from'], to: LogicWire['to']) {
  if (from.node === to.node) return;
  withGraph((g) => {
    if (g.wires.some((w) => w.from.node === from.node && w.from.port === from.port && w.to.node === to.node && w.to.port === to.port)) return;
    g.wires.push({ id: uid('w'), from, to });
  });
}

export function duplicateSelection() {
  const g = currentGraph();
  const { selected } = useLogicUI.getState();
  if (!g || !selected.length) return;
  const nodes = g.nodes.filter((n) => selected.includes(n.id));
  const wires = g.wires.filter((w) => selected.includes(w.from.node) && selected.includes(w.to.node));
  const ids = insertNodes(nodes, wires, 40, 40);
  useLogicUI.setState({ selected: ids });
}

/** Copie des nœuds (nouveaux identifiants) décalés de dx, dy. Renvoie les nouveaux identifiants. */
function insertNodes(nodes: LogicNode[], wires: LogicWire[], dx: number, dy: number) {
  const map = new Map<string, string>();
  const copies = nodes.map((n) => {
    const id = uid('n');
    map.set(n.id, id);
    return { ...structuredClone(n), id, x: n.x + dx, y: n.y + dy };
  });
  const w2 = wires.map((w) => ({ id: uid('w'), from: { ...w.from, node: map.get(w.from.node)! }, to: { ...w.to, node: map.get(w.to.node)! } }));
  withGraph((g) => {
    g.nodes.push(...copies);
    g.wires.push(...w2);
  });
  return copies.map((c) => c.id);
}

export function saveMacro(name: string) {
  const g = currentGraph();
  const { selected } = useLogicUI.getState();
  if (!g || !selected.length) return;
  const nodes = g.nodes.filter((n) => selected.includes(n.id));
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const macro: LogicMacro = {
    id: uid('mac'),
    name,
    nodes: nodes.map((n) => ({ ...structuredClone(n), x: n.x - minX, y: n.y - minY })),
    wires: structuredClone(g.wires.filter((w) => selected.includes(w.from.node) && selected.includes(w.to.node))),
  };
  mutate((p) => {
    p.macros = [...(p.macros ?? []), macro];
  });
}

export function insertMacro(id: string, x: number, y: number) {
  const m = useStore.getState().project.macros?.find((x) => x.id === id);
  if (!m) return;
  const ids = insertNodes(m.nodes, m.wires, Math.round(x), Math.round(y));
  useLogicUI.setState({ selected: ids, wire: null });
}

export function deleteMacro(id: string) {
  mutate((p) => {
    p.macros = (p.macros ?? []).filter((m) => m.id !== id);
  });
}

export function addVariable() {
  const vars = useStore.getState().project.variables ?? [];
  let i = vars.length + 1;
  while (vars.some((v) => v.name === `variable${i}`)) i++;
  const name = `variable${i}`;
  mutate((p) => {
    p.variables = [...(p.variables ?? []), { id: uid('v'), name, value: '' }];
  });
  return name;
}

export function updateVariable(id: string, patch: { name?: string; value?: string }, coalesce?: string) {
  mutate((p) => {
    const v = p.variables?.find((x) => x.id === id);
    if (v) Object.assign(v, patch);
  }, coalesce);
}

export function deleteVariable(id: string) {
  mutate((p) => {
    p.variables = (p.variables ?? []).filter((v) => v.id !== id);
  });
}
