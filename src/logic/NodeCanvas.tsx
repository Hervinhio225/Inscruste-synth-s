import { useEffect, useRef, useState } from 'react';
import type { LogicGraph, LogicNode } from '../model/types';
import { addMacroDrop, NODE_DND, MACRO_DND } from './dnd';
import { addNode, addWire, moveNodes, useLogicUI } from './actions';
import { logicEngine, useLogic } from './engine';
import { familyOf, HEAD_H, NODE_W, nodeDef, portPos, portRows, ROW_H } from './nodes';

interface View {
  x: number;
  y: number;
  z: number;
}

const views = new Map<string, View>();

function wirePath(x1: number, y1: number, x2: number, y2: number) {
  const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

export function NodeCanvas({ graph }: { graph: LogicGraph }) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => views.get(graph.id) ?? { x: 40, y: 40, z: 1 });
  const [drag, setDrag] = useState<{ from: { node: string; port: string }; x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const { selected, wire, debug } = useLogicUI();
  const running = useLogic((s) => s.running);
  const wires = useLogic((s) => s.wires);
  const status = useLogic((s) => s.status);
  const [, setTick] = useState(0);

  useEffect(() => {
    setView(views.get(graph.id) ?? { x: 40, y: 40, z: 1 });
  }, [graph.id]);
  useEffect(() => {
    views.set(graph.id, view);
  }, [graph.id, view]);
  // Les câbles parcourus s'allument un instant : on redessine tant que la logique tourne.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, [running]);

  const toWorld = (cx: number, cy: number) => {
    const r = host.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z };
  };

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const now = performance.now();

  const onBgDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target as HTMLElement;
    if (target.closest('.lnode') || target.closest('.lwire-hit')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // Maj + glisser : sélection par cadre ; sinon déplacement de la vue.
    if (e.shiftKey && e.button === 0) {
      const w = toWorld(e.clientX, e.clientY);
      setBox({ x0: w.x, y0: w.y, x1: w.x, y1: w.y });
      return;
    }
    useLogicUI.setState({ selected: [], wire: null });
    const start = { cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y };
    const move = (ev: PointerEvent) => setView((v) => ({ ...v, x: start.vx + ev.clientX - start.cx, y: start.vy + ev.clientY - start.cy }));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onMove = (e: React.PointerEvent) => {
    if (drag) {
      const w = toWorld(e.clientX, e.clientY);
      setDrag({ ...drag, x: w.x, y: w.y });
    } else if (box) {
      const w = toWorld(e.clientX, e.clientY);
      setBox({ ...box, x1: w.x, y1: w.y });
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (drag) {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const port = el?.closest('[data-side="in"]') as HTMLElement | null;
      if (port) addWire(drag.from, { node: port.dataset.node!, port: port.dataset.port! });
      setDrag(null);
    }
    if (box) {
      const [x0, x1] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)];
      const [y0, y1] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)];
      const ids = graph.nodes.filter((n) => n.x + NODE_W > x0 && n.x < x1 && n.y + 60 > y0 && n.y < y1).map((n) => n.id);
      useLogicUI.setState({ selected: ids, wire: null });
      setBox(null);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = host.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const z = Math.min(2, Math.max(0.3, view.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    setView({ z, x: mx - ((mx - view.x) * z) / view.z, y: my - ((my - view.y) * z) / view.z });
  };

  const startNodeDrag = (e: React.PointerEvent, n: LogicNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const sel = selected.includes(n.id) ? selected : e.shiftKey ? [...selected, n.id] : [n.id];
    useLogicUI.setState({ selected: sel, wire: null });
    let last = { x: e.clientX, y: e.clientY };
    const key = `lmove:${Date.now()}`;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - last.x) / view.z;
      const dy = (ev.clientY - last.y) / view.z;
      if (!dx && !dy) return;
      last = { x: ev.clientX, y: ev.clientY };
      moveNodes(sel, dx, dy, key);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const fit = () => {
    if (!graph.nodes.length || !host.current) return setView({ x: 40, y: 40, z: 1 });
    const r = host.current.getBoundingClientRect();
    const x0 = Math.min(...graph.nodes.map((n) => n.x)) - 40;
    const y0 = Math.min(...graph.nodes.map((n) => n.y)) - 40;
    const x1 = Math.max(...graph.nodes.map((n) => n.x + NODE_W)) + 40;
    const y1 = Math.max(...graph.nodes.map((n) => n.y + 140)) + 40;
    const z = Math.min(1.2, Math.max(0.3, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    setView({ z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z });
  };
  useEffect(() => {
    const onFit = () => fit();
    window.addEventListener('incruste:logic-fit', onFit);
    return () => window.removeEventListener('incruste:logic-fit', onFit);
  });

  return (
    <div
      ref={host}
      className={`node-canvas ${running ? 'running' : ''}`}
      onPointerDown={onBgDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onWheel={onWheel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(NODE_DND) || e.dataTransfer.types.includes(MACRO_DND)) e.preventDefault();
      }}
      onDrop={(e) => {
        const w = toWorld(e.clientX, e.clientY);
        const t = e.dataTransfer.getData(NODE_DND);
        if (t) addNode(t, w.x - NODE_W / 2, w.y - 14);
        const m = e.dataTransfer.getData(MACRO_DND);
        if (m) addMacroDrop(m, w.x, w.y);
      }}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}
    >
      <div className="node-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <svg className="wire-layer" width="1" height="1">
          {graph.wires.map((w) => {
            const a = nodeById.get(w.from.node);
            const b = nodeById.get(w.to.node);
            const da = a && nodeDef(a.type);
            const db = b && nodeDef(b.type);
            if (!a || !b || !da || !db) return null;
            const p1 = portPos(da, a.x, a.y, 'out', w.from.port);
            const p2 = portPos(db, b.x, b.y, 'in', w.to.port);
            const d = wirePath(p1.x, p1.y, p2.x, p2.y);
            const info = wires[w.id];
            const hot = running && info && now - info.at < 700;
            const color = familyOf(a.type).color;
            return (
              <g key={w.id}>
                <path
                  className="lwire-hit"
                  d={d}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    useLogicUI.setState({ wire: w.id, selected: [] });
                  }}
                />
                <path className={`lwire ${w.id === wire ? 'sel' : ''} ${hot ? 'hot' : ''}`} d={d} style={{ stroke: color }} />
                {debug && running && info && (
                  <text className={`lwire-value ${hot ? 'hot' : ''}`} x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2 - 7} textAnchor="middle">
                    {info.v.length > 34 ? `${info.v.slice(0, 33)}…` : info.v}
                  </text>
                )}
              </g>
            );
          })}
          {drag &&
            (() => {
              const a = nodeById.get(drag.from.node);
              const da = a && nodeDef(a.type);
              if (!a || !da) return null;
              const p1 = portPos(da, a.x, a.y, 'out', drag.from.port);
              return <path className="lwire dragging" d={wirePath(p1.x, p1.y, drag.x, drag.y)} />;
            })()}
          {box && <rect className="select-box" x={Math.min(box.x0, box.x1)} y={Math.min(box.y0, box.y1)} width={Math.abs(box.x1 - box.x0)} height={Math.abs(box.y1 - box.y0)} />}
        </svg>

        {graph.nodes.map((n) => {
          const def = nodeDef(n.type);
          if (!def) return null;
          const fam = familyOf(n.type);
          const rows = portRows(def);
          const summary = def.summary?.(n.params);
          const st = status[n.id];
          const canFire = n.type === 'button' || def.connector;
          return (
            <div
              key={n.id}
              className={`lnode ${selected.includes(n.id) ? 'sel' : ''}`}
              style={{ left: n.x, top: n.y, width: NODE_W, ['--fam' as string]: fam.color }}
              onPointerDown={(e) => startNodeDrag(e, n)}
            >
              <div className="lnode-head" style={{ height: HEAD_H }}>
                <span className="lnode-dot" />
                <span className="lnode-title ellipsis">{n.title || def.label}</span>
                {canFire && (
                  <button
                    className="lnode-fire"
                    disabled={!running}
                    title={running ? (n.type === 'button' ? 'Déclencher' : 'Envoyer un message simulé') : 'Démarre la logique pour déclencher'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => logicEngine().fire(n.id)}
                  >
                    ▶
                  </button>
                )}
              </div>
              <div className="lnode-ports" style={{ height: rows * ROW_H + 12 }}>
                {Array.from({ length: rows }, (_, i) => {
                  const inp = def.inputs[i];
                  const out = def.outputs[i];
                  return (
                    <div key={i} className="lnode-row" style={{ top: 6 + i * ROW_H, height: ROW_H }}>
                      {inp && (
                        <span className="lport in" data-side="in" data-node={n.id} data-port={inp.id}>
                          <span className="lport-dot" />
                          {inp.label}
                        </span>
                      )}
                      {out && (
                        <span
                          className="lport out"
                          data-side="out"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            (host.current as HTMLElement).setPointerCapture(e.pointerId);
                            const w = toWorld(e.clientX, e.clientY);
                            setDrag({ from: { node: n.id, port: out.id }, x: w.x, y: w.y });
                          }}
                        >
                          {out.label}
                          <span className="lport-dot" />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {(summary || st) && (
                <div className="lnode-foot">
                  {summary && <div className="lnode-summary ellipsis">{summary}</div>}
                  {st && running && <div className="lnode-status ellipsis">{st}</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {graph.nodes.length === 0 && (
        <div className="node-empty">
          Glisse des nœuds depuis la bibliothèque à gauche, puis relie une sortie (à droite d'un nœud) à une entrée (à gauche d'un autre).
        </div>
      )}
      <div className="node-zoom mono">{Math.round(view.z * 100)} %</div>
    </div>
  );
}
