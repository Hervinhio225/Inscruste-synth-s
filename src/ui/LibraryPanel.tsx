import { useState } from 'react';
import { EFFECTS, UNIVERSES } from '../model/effects';
import { PRESETS } from '../model/presets';
import { useStore } from '../store';
import { Panel } from './widgets';

export const DND_TYPE = 'application/x-incruste';
export type LibItem = { kind: 'effect' | 'preset'; id: string };

/** Applique un élément de la bibliothèque (effet ou préréglage) à un calque. */
export function applyLibItem(item: LibItem, layerId: string) {
  const s = useStore.getState();
  if (item.kind === 'effect') {
    s.addEffect(layerId, item.id);
    s.set({ status: `Effet « ${EFFECTS.find((e) => e.type === item.id)?.label} » ajouté` });
  } else {
    const p = PRESETS.find((x) => x.id === item.id);
    if (p) {
      s.applyPreset(layerId, p.apply);
      s.set({ status: `Animation « ${p.label} » appliquée` });
    }
  }
  s.select(layerId);
}

export function readLibItem(e: DragEvent | React.DragEvent): LibItem | null {
  const raw = e.dataTransfer?.getData(DND_TYPE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LibItem;
  } catch {
    return null;
  }
}

export function LibraryPanel() {
  const [tab, setTab] = useState<'effects' | 'presets'>('effects');
  const selected = useStore((s) => s.selectedLayerId);

  const item = (it: LibItem, label: string, tip: string, extra?: string) => (
    <div
      key={`${it.kind}:${it.id}`}
      className="lib-item"
      draggable
      data-tip={tip}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_TYPE, JSON.stringify(it));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={() => {
        if (selected) applyLibItem(it, selected);
        else useStore.getState().set({ status: 'Sélectionne d’abord un calque' });
      }}
    >
      <span className={`lib-dot ${extra ?? ''}`} />
      <span className="ellipsis">{label}</span>
    </div>
  );

  return (
    <Panel
      title="Bibliothèque"
      className="lib-panel"
      actions={
        <div className="seg tiny">
          <button className={tab === 'effects' ? 'on' : ''} onClick={() => setTab('effects')}>
            Effets
          </button>
          <button className={tab === 'presets' ? 'on' : ''} onClick={() => setTab('presets')}>
            Animations
          </button>
        </div>
      }
    >
      <div className="lib">
        {tab === 'effects' &&
          UNIVERSES.map((u) => (
            <div key={u} className="lib-group">
              <div className="lib-title">{u}</div>
              {EFFECTS.filter((f) => f.universe === u).map((f) => item({ kind: 'effect', id: f.type }, f.label, f.description, `u-${UNIVERSES.indexOf(u)}`))}
            </div>
          ))}
        {tab === 'presets' &&
          (['Entrée et sortie', 'Effets animés'] as const).map((g) => (
            <div key={g} className="lib-group">
              <div className="lib-title">{g}</div>
              {PRESETS.filter((p) => p.group === g).map((p) => item({ kind: 'preset', id: p.id }, p.label, p.description, 'preset'))}
            </div>
          ))}
        <p className="hint lib-hint">Glisse sur un calque (canevas ou liste), ou double-clique pour l'appliquer au calque sélectionné.</p>
      </div>
    </Panel>
  );
}
