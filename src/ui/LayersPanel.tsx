import { useState } from 'react';
import type { Layer } from '../model/types';
import { currentScene, useStore } from '../store';
import { Icon } from './icons';
import { Panel } from './widgets';
import { applyLibItem, readLibItem } from './LibraryPanel';

export function kindIcon(l: Layer) {
  if (l.kind === 'text') return <Icon.text />;
  if (l.kind === 'image') return <Icon.image />;
  if (l.kind === 'video') return <Icon.video />;
  if (l.kind === 'audio') return <Icon.audio />;
  if (l.kind === 'rect' && l.shape === 'ellipse') return <Icon.ellipse />;
  return <Icon.rect />;
}

export function ScenesPanel() {
  const project = useStore((s) => s.project);
  const sceneId = useStore((s) => s.sceneId);
  const setScene = useStore((s) => s.setScene);
  const addScene = useStore((s) => s.addScene);
  const deleteScene = useStore((s) => s.deleteScene);
  return (
    <Panel
      title="Synthés"
      actions={
        <button className="icon-btn" data-tip="Nouveau synthé" onClick={addScene}>
          <Icon.plus />
        </button>
      }
    >
      <div className="list">
        {project.scenes.map((sc) => (
          <div key={sc.id} className={`list-item ${sc.id === sceneId ? 'selected' : ''}`} onClick={() => setScene(sc.id)}>
            <span className="scene-thumb" />
            <span className="grow ellipsis">{sc.name}</span>
            <span className="muted mono small">{(sc.duration / sc.fps).toFixed(1)} s</span>
            {project.scenes.length > 1 && (
              <button
                className="icon-btn ghost"
                data-tip="Supprimer"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteScene(sc.id);
                }}
              >
                <Icon.trash />
              </button>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function LayersPanel() {
  const scene = useStore(currentScene);
  const selected = useStore((s) => s.selectedLayerId);
  const select = useStore((s) => s.select);
  const updateLayer = useStore((s) => s.updateLayer);
  const moveLayer = useStore((s) => s.moveLayer);
  const deleteLayer = useStore((s) => s.deleteLayer);
  const duplicateLayer = useStore((s) => s.duplicateLayer);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <Panel
      title="Calques"
      className="grow-panel"
      actions={
        selected && (
          <>
            <button className="icon-btn" data-tip="Dupliquer  Ctrl+D" onClick={() => duplicateLayer(selected)}>
              <Icon.copy />
            </button>
            <button className="icon-btn" data-tip="Supprimer  Suppr" onClick={() => deleteLayer(selected)}>
              <Icon.trash />
            </button>
          </>
        )
      }
    >
      <div className="list">
        {scene.layers.length === 0 && <div className="empty">Choisis l'outil Texte (T) ou Forme (R) puis clique dans le canevas.</div>}
        {scene.layers.map((l, i) => (
          <div
            key={l.id}
            draggable
            onDragStart={() => setDragId(l.id)}
            onDragOver={(e) => {
              e.preventDefault();
              setOverIdx(i);
            }}
            onDragEnd={() => {
              setDragId(null);
              setOverIdx(null);
            }}
            onDrop={(e) => {
              const lib = readLibItem(e);
              if (lib) applyLibItem(lib, l.id);
              else if (dragId) moveLayer(dragId, i);
              setDragId(null);
              setOverIdx(null);
            }}
            className={`list-item layer-item ${l.id === selected ? 'selected' : ''} ${overIdx === i && dragId ? 'drop-target' : ''} ${!l.visible ? 'hidden-layer' : ''}`}
            onClick={() => select(l.id)}
            onDoubleClick={() => setRenaming(l.id)}
          >
            <span className={`kind kind-${l.kind}`}>{kindIcon(l)}</span>
            {renaming === l.id ? (
              <input
                className="text-input inline"
                autoFocus
                defaultValue={l.name}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => {
                  updateLayer(l.id, { name: e.target.value || l.name });
                  setRenaming(null);
                }}
              />
            ) : (
              <span className="grow ellipsis">{l.name}</span>
            )}
            {l.maskId && (
              <span className="badge mask-badge" data-tip="Masqué par un autre calque">
                <Icon.mask />
              </span>
            )}
            {scene.layers.some((o) => o.maskId === l.id) && <span className="mask-tag">masque</span>}
            {l.editable && (
              <span className="badge" data-tip={`Champ du direct : ${l.fieldName || l.name}`}>
                <Icon.field />
              </span>
            )}
            <button
              className="icon-btn ghost"
              data-tip={l.locked ? 'Déverrouiller' : 'Verrouiller'}
              onClick={(e) => {
                e.stopPropagation();
                updateLayer(l.id, { locked: !l.locked });
              }}
            >
              {l.locked ? <Icon.lock /> : <Icon.unlock />}
            </button>
            <button
              className="icon-btn ghost"
              data-tip={l.visible ? 'Masquer' : 'Afficher'}
              onClick={(e) => {
                e.stopPropagation();
                updateLayer(l.id, { visible: !l.visible });
              }}
            >
              {l.visible ? <Icon.eye /> : <Icon.eyeOff />}
            </button>
          </div>
        ))}
      </div>
    </Panel>
  );
}
