import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EASES, allProps, evalProp, formatTime, getProp, sortedKeys } from '../model/anim';
import type { Keyframe, Layer, PropPath, Scene } from '../model/types';
import { currentScene, useStore } from '../store';
import { Icon } from './icons';
import { kindIcon } from './LayersPanel';
import { KeyToggle, animRows } from './PropertiesPanel';
import { ScrubNumber } from './widgets';

const LEFT_W = 300;
const PAD = 14;

function tickStep(ppf: number, fps: number): number {
  const candidates = [1, 2, 5, 10, fps / 2, fps, fps * 2, fps * 5, fps * 10, fps * 30];
  return candidates.find((c) => c * ppf >= 56) ?? fps * 60;
}

function KeyShape({ k, selected }: { k: Keyframe; selected: boolean }) {
  const cls = `kf ${selected ? 'sel' : ''}`;
  if (k.ease === 'hold')
    return (
      <svg className={cls} width="11" height="11" viewBox="0 0 11 11">
        <rect x="1.5" y="1.5" width="8" height="8" />
      </svg>
    );
  if (k.ease === 'linear')
    return (
      <svg className={cls} width="11" height="11" viewBox="0 0 11 11">
        <path d="M5.5 0.8L10.2 5.5 5.5 10.2 0.8 5.5z" />
      </svg>
    );
  // Courbes douces : losange arrondi (sablier pour élastique/rebond/dépassement).
  if (k.ease === 'easeIn' || k.ease === 'easeOut' || k.ease === 'easeInOut')
    return (
      <svg className={cls} width="11" height="11" viewBox="0 0 11 11">
        <circle cx="5.5" cy="5.5" r="4.4" />
      </svg>
    );
  return (
    <svg className={cls} width="11" height="11" viewBox="0 0 11 11">
      <path d="M1 1.5h9L1 9.5h9z" />
    </svg>
  );
}

function Ruler({ scene, ppf, width }: { scene: Scene; ppf: number; width: number }) {
  const setTime = useStore((s) => s.setTime);
  const updateScene = useStore((s) => s.updateScene);
  const ref = useRef<HTMLDivElement>(null);
  const mode = useRef<'scrub' | 'in' | 'out' | null>(null);
  const step = tickStep(ppf, scene.fps);
  const ticks: number[] = [];
  for (let f = 0; f <= scene.duration; f += step) ticks.push(f);

  const frameAt = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.round((clientX - r.left - PAD) / ppf);
  };

  return (
    <div
      ref={ref}
      className="ruler"
      style={{ width }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        const t = (e.target as HTMLElement).dataset.marker as 'in' | 'out' | undefined;
        mode.current = t ?? 'scrub';
        if (!t) setTime(frameAt(e.clientX));
      }}
      onPointerMove={(e) => {
        if (!mode.current) return;
        const f = Math.max(0, Math.min(scene.duration, frameAt(e.clientX)));
        if (mode.current === 'scrub') setTime(f);
        else if (mode.current === 'in') updateScene({ inEnd: Math.min(f, scene.outStart) }, 'mk-in');
        else updateScene({ outStart: Math.max(f, scene.inEnd) }, 'mk-out');
      }}
      onPointerUp={() => (mode.current = null)}
    >
      <div className="phase in" style={{ left: PAD, width: scene.inEnd * ppf }}>
        <span>Entrée</span>
      </div>
      <div className="phase loop" style={{ left: PAD + scene.inEnd * ppf, width: (scene.outStart - scene.inEnd) * ppf }}>
        <span>Boucle</span>
      </div>
      <div className="phase out" style={{ left: PAD + scene.outStart * ppf, width: (scene.duration - scene.outStart) * ppf }}>
        <span>Sortie</span>
      </div>
      <div className="marker" data-marker="in" style={{ left: PAD + scene.inEnd * ppf }} data-tip="Fin de l'entrée" />
      <div className="marker" data-marker="out" style={{ left: PAD + scene.outStart * ppf }} data-tip="Début de la sortie" />
      {ticks.map((f) => (
        <div key={f} className="tick" style={{ left: PAD + f * ppf }}>
          <span>{f % scene.fps === 0 ? `${f / scene.fps}s` : `${f}`}</span>
        </div>
      ))}
    </div>
  );
}

function PropTrack({ layer, name, ppf, width, duration }: { layer: Layer; name: PropPath; ppf: number; width: number; duration: number }) {
  const selectedKey = useStore((s) => s.selectedKey);
  const selectKey = useStore((s) => s.selectKey);
  const moveKey = useStore((s) => s.moveKey);
  const setTime = useStore((s) => s.setTime);
  const drag = useRef<{ keyId: string; startX: number; t0: number } | null>(null);
  const pr = getProp(layer, name);
  const keys = pr ? sortedKeys(pr) : [];
  return (
    <div className="track prop-track" style={{ width }} onPointerDown={() => selectKey(null)}>
      {keys.length > 1 && (
        <div className="key-span" style={{ left: PAD + keys[0].t * ppf, width: (keys[keys.length - 1].t - keys[0].t) * ppf }} />
      )}
      {keys.map((k) => {
        const sel = selectedKey?.keyId === k.id;
        return (
          <div
            key={k.id}
            className="kf-hit"
            style={{ left: PAD + k.t * ppf }}
            data-tip={`Image ${k.t} · ${EASES.find((e) => e.name === k.ease)?.label}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              selectKey({ layerId: layer.id, prop: name, keyId: k.id });
              drag.current = { keyId: k.id, startX: e.clientX, t0: k.t };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const nt = Math.max(0, Math.min(duration, d.t0 + Math.round((e.clientX - d.startX) / ppf)));
              moveKey({ layerId: layer.id, prop: name, keyId: d.keyId }, nt);
            }}
            onPointerUp={() => (drag.current = null)}
            onDoubleClick={() => setTime(k.t)}
          >
            <KeyShape k={k} selected={sel} />
          </div>
        );
      })}
    </div>
  );
}

/** Barre d'un média (vidéo ou son) : on la fait glisser pour choisir quand la lecture commence. */
function MediaBar({ layer, ppf, scene }: { layer: Layer; ppf: number; scene: Scene }) {
  const updateLayer = useStore((s) => s.updateLayer);
  const drag = useRef<{ x: number; f0: number } | null>(null);
  if (layer.kind !== 'video' && layer.kind !== 'audio') return null;
  const start = layer.startFrame;
  const len = layer.loop || !layer.mediaDuration ? scene.duration - start : Math.min(scene.duration - start, layer.mediaDuration * scene.fps);
  return (
    <div
      className={`media-bar kind-${layer.kind} ${layer.loop ? 'loop' : ''}`}
      style={{ left: PAD + start * ppf, width: Math.max(4, len * ppf) }}
      data-tip={`${layer.fileName} · démarre à l'image ${start}${layer.loop ? ' · en boucle' : ''}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, f0: start };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const f = Math.max(0, Math.min(scene.duration - 1, d.f0 + Math.round((e.clientX - d.x) / ppf)));
        if (f !== layer.startFrame) updateLayer(layer.id, { startFrame: f } as Partial<Layer>, `media-start:${layer.id}`);
      }}
      onPointerUp={() => (drag.current = null)}
    >
      {layer.fileName}
    </div>
  );
}

function LayerTrack({ layer, ppf, width, scene }: { layer: Layer; ppf: number; width: number; scene: Scene }) {
  const duration = scene.duration;
  const all = new Set<number>();
  for (const p of allProps(layer)) for (const k of p.keys) all.add(k.t);
  return (
    <div className="track layer-track" style={{ width }}>
      <div className={`layer-bar kind-${layer.kind}`} style={{ left: PAD, width: duration * ppf }} />
      <MediaBar layer={layer} ppf={ppf} scene={scene} />
      {[...all].map((t) => (
        <div key={t} className="summary-kf" style={{ left: PAD + t * ppf }} />
      ))}
    </div>
  );
}

function KeyNav({ layer, name }: { layer: Layer; name: PropPath }) {
  const time = useStore((s) => s.time);
  const setTime = useStore((s) => s.setTime);
  const pr = getProp(layer, name);
  const keys = pr ? sortedKeys(pr) : [];
  const prev = [...keys].reverse().find((k) => k.t < time);
  const next = keys.find((k) => k.t > time);
  return (
    <span className="keynav">
      <button style={{ visibility: keys.length ? 'visible' : 'hidden' }} disabled={!prev} onClick={() => prev && setTime(prev.t)} data-tip="Image clé précédente">
        ‹
      </button>
      <KeyToggle layer={layer} path={name} />
      <button style={{ visibility: keys.length ? 'visible' : 'hidden' }} disabled={!next} onClick={() => next && setTime(next.t)} data-tip="Image clé suivante">
        ›
      </button>
    </span>
  );
}

function Transport() {
  const scene = useStore(currentScene);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const loop = useStore((s) => s.loopPlayback);
  const setTime = useStore((s) => s.setTime);
  const setPlaying = useStore((s) => s.setPlaying);
  const set = useStore((s) => s.set);
  return (
    <div className="transport">
      <button className="icon-btn" data-tip="Début  Origine" onClick={() => setTime(0)}>
        <Icon.toStart />
      </button>
      <button className="icon-btn" data-tip="Image précédente  ←" onClick={() => setTime(time - 1)}>
        <Icon.stepBack />
      </button>
      <button className={`icon-btn play ${playing ? 'on' : ''}`} data-tip="Lecture / pause  Espace" onClick={() => setPlaying(!playing)}>
        {playing ? <Icon.pause /> : <Icon.play />}
      </button>
      <button className="icon-btn" data-tip="Image suivante  →" onClick={() => setTime(time + 1)}>
        <Icon.stepFwd />
      </button>
      <button className="icon-btn" data-tip="Fin  Fin" onClick={() => setTime(scene.duration)}>
        <Icon.toEnd />
      </button>
      <button className={`icon-btn ${loop ? 'on' : ''}`} data-tip="Lecture en boucle" onClick={() => set({ loopPlayback: !loop })}>
        <Icon.loop />
      </button>
      <span className="timecode">{formatTime(time, scene.fps)}</span>
      <span className="muted mono small">
        {time} / {scene.duration} im. · {scene.fps} i/s
      </span>
    </div>
  );
}

function EaseBar() {
  const scene = useStore(currentScene);
  const selectedKey = useStore((s) => s.selectedKey);
  const setKeyEase = useStore((s) => s.setKeyEase);
  const deleteKey = useStore((s) => s.deleteKey);
  if (!selectedKey) return <span className="ease-bar muted small">Clique sur une image clé pour choisir sa courbe</span>;
  const layer = scene.layers.find((l) => l.id === selectedKey.layerId);
  const key = layer && getProp(layer, selectedKey.prop)?.keys.find((k) => k.id === selectedKey.keyId);
  if (!layer || !key) return null;
  return (
    <span className="ease-bar">
      <span className="muted small">
        {layer.name} › {animRows(layer).find((r) => r.path === selectedKey.prop)?.label} · courbe
      </span>
      <div className="seg">
        {EASES.map((e) => (
          <button key={e.name} className={key.ease === e.name ? 'on' : ''} onClick={() => setKeyEase(selectedKey, e.name)}>
            {e.label}
          </button>
        ))}
      </div>
      <button className="icon-btn" data-tip="Supprimer l'image clé  Suppr" onClick={() => deleteKey(selectedKey)}>
        <Icon.trash />
      </button>
    </span>
  );
}

export function Timeline() {
  const scene = useStore(currentScene);
  const time = useStore((s) => s.time);
  const expanded = useStore((s) => s.expanded);
  const toggleExpanded = useStore((s) => s.toggleExpanded);
  const selected = useStore((s) => s.selectedLayerId);
  const select = useStore((s) => s.select);
  const setPropValue = useStore((s) => s.setPropValue);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [areaW, setAreaW] = useState(800);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const el = scrollRef.current!;
    const ro = new ResizeObserver(() => setAreaW(el.clientWidth - LEFT_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ppf = Math.max(1, ((areaW - PAD * 2) / scene.duration) * zoom);
  const width = scene.duration * ppf + PAD * 2;

  // Pendant la lecture, garder la tête de lecture visible.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom <= 1) return;
    const x = PAD + time * ppf;
    if (x < el.scrollLeft || x > el.scrollLeft + areaW - 40) el.scrollLeft = Math.max(0, x - 60);
  }, [time, ppf, zoom, areaW]);

  return (
    <div className="panel timeline">
      <div className="panel-head timeline-head">
        <span className="panel-title">Ligne de temps · {scene.name}</span>
        <Transport />
        <EaseBar />
        <span className="zoom-ctl">
          <Icon.zoom />
          <input type="range" min={1} max={8} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </span>
      </div>
      <div className="timeline-scroll" ref={scrollRef}>
        <div className="timeline-grid" style={{ width: LEFT_W + width }}>
          <div className="tl-row tl-header">
            <div className="tl-left">
              <span className="muted small">Calque / propriété</span>
              <span className="muted small">Valeur</span>
            </div>
            <Ruler scene={scene} ppf={ppf} width={width} />
          </div>
          {scene.layers.map((l) => (
            <div key={l.id} className="tl-group">
              <div className={`tl-row layer-row ${selected === l.id ? 'selected' : ''}`} onClick={() => select(l.id)}>
                <div className="tl-left">
                  <button
                    className="chev"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpanded(l.id);
                    }}
                  >
                    <Icon.chevron open={!!expanded[l.id]} />
                  </button>
                  <span className={`kind kind-${l.kind}`}>{kindIcon(l)}</span>
                  <span className="grow ellipsis">{l.name}</span>
                </div>
                <LayerTrack layer={l} ppf={ppf} width={width} scene={scene} />
              </div>
              {expanded[l.id] &&
                animRows(l).map(({ path: n, label, ui }) => (
                    <div key={n} className={`tl-row prop-row-tl ${n.startsWith('fx:') ? 'fx-row' : ''}`}>
                      <div className="tl-left">
                        <KeyNav layer={l} name={n} />
                        <span className="grow ellipsis">{label}</span>
                        <ScrubNumber
                          value={evalProp(getProp(l, n)!, time)}
                          width={64}
                          step={ui.step ?? 1}
                          min={ui.min}
                          max={ui.max}
                          decimals={ui.decimals}
                          onChange={(v) => setPropValue(l.id, n, v, `tl:${l.id}:${n}`)}
                        />
                      </div>
                      <PropTrack layer={l} name={n} ppf={ppf} width={width} duration={scene.duration} />
                    </div>
                  ))}
            </div>
          ))}
          <div className="playhead" style={{ left: LEFT_W + PAD + time * ppf }}>
            <div className="playhead-cap" />
          </div>
        </div>
      </div>
    </div>
  );
}
