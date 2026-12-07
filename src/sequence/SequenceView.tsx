import { useEffect, useState } from 'react';
import { formatTime } from '../model/anim';
import type { RundownItem } from '../model/types';
import { Monitor } from '../render/Monitor';
import { useStore } from '../store';
import { Icon } from '../ui/icons';
import { Panel, Row, ScrubNumber, TextInput } from '../ui/widgets';
import { OutputsBar } from './Outputs';
import { ModerationList } from '../logic/LogicView';
import { FRAME_OPTIONS, SocialFrame, type FrameKind } from '../logic/SocialFrame';
import { usePlayout } from './playout';

const PHASE_LABEL = { in: 'Entrée', loop: 'Boucle', out: 'Sortie' } as const;

export function SequenceView() {
  const project = useStore((s) => s.project);
  const addRundownItem = useStore((s) => s.addRundownItem);
  const updateRundownItem = useStore((s) => s.updateRundownItem);
  const deleteRundownItem = useStore((s) => s.deleteRundownItem);
  const moveRundownItem = useStore((s) => s.moveRundownItem);
  const { cuedId, cue, live, take, takeOut, clearAll, updateFields } = usePlayout();
  const [dragId, setDragId] = useState<string | null>(null);
  // Écoute antenne : le son des vidéos et des calques son sort aussi par l'ordinateur.
  const [listen, setListen] = useState(true);
  // Aperçu en situation (cadre façon direct sur les réseaux).
  const [frame, setFrame] = useState<FrameKind>(() => (localStorage.getItem('incruste.frame') as FrameKind) || 'none');
  useEffect(() => localStorage.setItem('incruste.frame', frame), [frame]);
  const hasModeration = (project.logic ?? []).some((g) => g.enabled && g.nodes.some((n) => n.type === 'moderation' && !n.params.auto));
  const vertical = frame === 'instagram' && project.scenes.some((s) => s.height > s.width);

  const rundown = project.rundown;
  const cued = rundown.find((r) => r.id === cuedId) ?? null;
  const cuedScene = cued ? project.scenes.find((s) => s.id === cued.sceneId) : undefined;

  useEffect(() => {
    if (!cuedId && rundown[0]) cue(rundown[0].id);
  }, [cuedId, rundown, cue]);

  const isLive = (id: string) => live.some((l) => l.itemId === id && l.phase !== 'out');
  const doTake = (item: RundownItem | null) => {
    if (!item) return;
    const sc = project.scenes.find((s) => s.id === item.sceneId);
    if (sc) take(item, sc);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const idx = rundown.findIndex((r) => r.id === cuedId);
      if (e.key === 'F2') {
        e.preventDefault();
        doTake(cued);
      } else if (e.key === 'F3') {
        e.preventDefault();
        if (cued) takeOut(cued.id);
      } else if (e.key === 'F4') {
        e.preventDefault();
        clearAll();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const r = rundown[Math.min(rundown.length - 1, idx + 1)];
        if (r) cue(r.id);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const r = rundown[Math.max(0, idx - 1)];
        if (r) cue(r.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const editableLayers = cuedScene?.layers.filter((l) => l.editable && l.kind === 'text') ?? [];

  return (
    <div className="sequence">
      <Panel
        title="Conducteur"
        className="rundown-panel"
        actions={
          <select
            className="select small"
            value=""
            onChange={(e) => {
              if (e.target.value) addRundownItem(e.target.value);
            }}
          >
            <option value="">+ Ajouter un synthé…</option>
            {project.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        }
      >
        <div className="rundown">
          <div className="rundown-head">
            <span>#</span>
            <span />
            <span>Élément</span>
            <span>Synthé</span>
            <span>Couche</span>
            <span />
          </div>
          {rundown.map((r, i) => {
            const sc = project.scenes.find((s) => s.id === r.sceneId);
            const onAir = isLive(r.id);
            return (
              <div
                key={r.id}
                draggable
                onDragStart={() => setDragId(r.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId) moveRundownItem(dragId, i);
                  setDragId(null);
                }}
                className={`rundown-row ${r.id === cuedId ? 'cued' : ''} ${onAir ? 'on-air' : ''}`}
                onClick={() => cue(r.id)}
                onDoubleClick={() => doTake(r)}
              >
                <span className="mono muted">{String(i + 1).padStart(2, '0')}</span>
                <span className={`lamp ${onAir ? 'red' : r.id === cuedId ? 'green' : ''}`} />
                <span className="ellipsis">
                  <b>{r.label}</b>
                  <span className="muted small ellipsis"> {Object.values(r.fields).join(' · ')}</span>
                </span>
                <span className="muted ellipsis">{sc?.name ?? '?'}</span>
                <span className="mono">{r.channel}</span>
                <button
                  className="icon-btn ghost"
                  data-tip="Retirer du conducteur"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteRundownItem(r.id);
                  }}
                >
                  <Icon.trash />
                </button>
              </div>
            );
          })}
          {rundown.length === 0 && <div className="empty">Ajoute un synthé au conducteur avec le menu ci-dessus.</div>}
        </div>
        <div className="rundown-help muted small">
          ↑ ↓ choisir · <kbd>F2</kbd> Antenne · <kbd>F3</kbd> Retirer · <kbd>F4</kbd> Tout retirer · double-clic = Antenne
        </div>
      </Panel>

      <div className="seq-right">
        <div className="monitors">
          <div className="monitor preview">
            <div className="monitor-label">
              <span className="lamp green" /> Prévisualisation
              <span className="muted small"> {cued ? `· ${cued.label}` : ''}</span>
            </div>
            <Monitor
              getLayers={() => {
                const st = useStore.getState().project;
                const it = st.rundown.find((r) => r.id === usePlayout.getState().cuedId);
                const sc = it && st.scenes.find((s) => s.id === it.sceneId);
                return it && sc ? [{ key: `pv-${it.id}`, scene: sc, t: sc.inEnd, fields: it.fields, channel: it.channel }] : [];
              }}
            />
          </div>
          <div className={`monitor program ${live.some((l) => l.phase !== 'out') ? 'hot' : ''}`}>
            <div className="monitor-label">
              <span className={`lamp ${live.length ? 'red' : ''}`} /> Antenne
              <span className="muted small"> · {live.length} couche{live.length > 1 ? 's' : ''}</span>
              <select className="select small frame-select" value={frame} onChange={(e) => setFrame(e.target.value as FrameKind)} data-tip="Aperçu en situation : le direct vu dans une appli">
                {FRAME_OPTIONS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <button
                className={`icon-btn listen ${listen ? 'on' : ''}`}
                data-tip={listen ? 'Écoute antenne activée : couper' : 'Écoute antenne coupée : activer'}
                onClick={() => setListen(!listen)}
              >
                <Icon.audio />
              </button>
            </div>
            <SocialFrame kind={frame}>
            <Monitor
              key={vertical ? 'v' : 'h'}
              width={vertical ? 1080 : 1920}
              height={vertical ? 1920 : 1080}
              audio={listen}
              getLayers={() => {
                const st = useStore.getState().project;
                return usePlayout
                  .getState()
                  .live.map((l) => {
                    const sc = st.scenes.find((s) => s.id === l.sceneId);
                    return sc ? { key: l.key, scene: sc, t: l.t, fields: l.fields, channel: l.channel, clock: l.elapsed } : null;
                  })
                  .filter((x): x is NonNullable<typeof x> => !!x);
              }}
            />
            </SocialFrame>
          </div>
        </div>

        <div className="take-bar">
          <button className="btn take" disabled={!cued} onClick={() => doTake(cued)}>
            <Icon.live /> Antenne <kbd>F2</kbd>
          </button>
          <button className="btn" disabled={!cued || !isLive(cued.id)} onClick={() => cued && takeOut(cued.id)}>
            <Icon.stop /> Retirer <kbd>F3</kbd>
          </button>
          <button className="btn" disabled={live.length === 0} onClick={clearAll}>
            Tout retirer <kbd>F4</kbd>
          </button>
          <span className="grow" />
          <OutputsBar />
        </div>

        <div className="seq-bottom">
          <Panel title={cued ? `Formulaire du direct · ${cued.label}` : 'Formulaire du direct'} className="form-panel">
            {!cued ? (
              <div className="empty">Sélectionne un élément du conducteur.</div>
            ) : (
              <div className="live-form">
                <Row label="Libellé">
                  <TextInput value={cued.label} onChange={(v) => updateRundownItem(cued.id, { label: v }, `lbl:${cued.id}`)} />
                </Row>
                <Row label="Couche">
                  <ScrubNumber value={cued.channel} step={0.05} min={1} max={20} onChange={(v) => updateRundownItem(cued.id, { channel: Math.round(v) }, `ch:${cued.id}`)} />
                </Row>
                {editableLayers.length === 0 && (
                  <p className="hint">Ce synthé n'a pas de champ modifiable. Dans l'Éditeur, coche « Modifiable » sur un calque texte.</p>
                )}
                {editableLayers.map((l) => (
                  <Row key={l.id} label={l.kind === 'text' ? l.fieldName || l.name : l.name}>
                    <TextInput
                      value={cued.fields[l.id] ?? (l.kind === 'text' ? l.text : '')}
                      onChange={(v) => {
                        const fields = { ...cued.fields, [l.id]: v };
                        updateRundownItem(cued.id, { fields }, `f:${cued.id}:${l.id}`);
                        if (isLive(cued.id)) updateFields(cued.id, fields);
                      }}
                    />
                  </Row>
                ))}
                {isLive(cued.id) && <p className="hint live-hint">À l'antenne : tes modifications sont appliquées en direct.</p>}
              </div>
            )}
          </Panel>
          {hasModeration && (
            <Panel title="Modération" className="moderation-panel">
              <ModerationList compact />
            </Panel>
          )}
          <Panel title="À l'antenne" className="onair-panel">
            {live.length === 0 && <div className="empty">Rien à l'antenne.</div>}
            {[...live]
              .sort((a, b) => b.channel - a.channel)
              .map((l) => {
                const sc = project.scenes.find((s) => s.id === l.sceneId);
                const it = rundown.find((r) => r.id === l.itemId);
                const pct = sc ? Math.min(100, (l.t / sc.duration) * 100) : 0;
                return (
                  <div key={l.key} className="onair-row">
                    <span className="mono chan">C{l.channel}</span>
                    <span className="grow ellipsis">{it?.label ?? sc?.name}</span>
                    <span className={`phase-chip ${l.phase}`}>{PHASE_LABEL[l.phase]}</span>
                    <span className="mono small muted">{sc ? formatTime(Math.max(0, l.t), sc.fps) : ''}</span>
                    <div className="onair-progress">
                      <div style={{ width: `${pct}%` }} />
                    </div>
                    <button className="icon-btn" data-tip="Retirer" disabled={l.phase === 'out'} onClick={() => takeOut(l.itemId)}>
                      <Icon.stop />
                    </button>
                  </div>
                );
              })}
          </Panel>
        </div>
      </div>
    </div>
  );
}
