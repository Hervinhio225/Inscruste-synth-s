import { useEffect, useRef, useState } from 'react';
import type { LogicNode } from '../model/types';
import { useStore } from '../store';
import { Icon } from '../ui/icons';
import { Panel, Row, TextInput } from '../ui/widgets';
import {
  addGraph,
  addVariable,
  deleteGraph,
  deleteMacro,
  deleteSelection,
  deleteVariable,
  duplicateSelection,
  graphOf,
  insertMacro,
  saveMacro,
  updateGraph,
  updateNode,
  updateParams,
  updateVariable,
  useLogicUI,
} from './actions';
import { MACRO_DND, NODE_DND } from './dnd';
import { facebookAccount, logicEngine, saveFacebookAccount, show, useLogic, type ModerationEntry } from './engine';
import { NodeCanvas } from './NodeCanvas';
import { FAMILIES, NODES, nodeDef, type NodeParam } from './nodes';
import { makeComment, type SocialComment } from './simulator';

export function LogicView() {
  const project = useStore((s) => s.project);
  const { graphId, selected, bottom } = useLogicUI();
  const graph = graphOf(project, graphId);
  const running = useLogic((s) => s.running);
  const modCount = useLogic((s) => s.moderation.length);

  // Raccourcis de l'écran Logique.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (graph) useLogicUI.setState({ selected: graph.nodes.map((n) => n.id) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [graph]);

  const node = graph && selected.length === 1 ? graph.nodes.find((n) => n.id === selected[0]) : undefined;

  return (
    <div className="logic">
      <div className="logic-left">
        <GraphsPanel />
        <LibraryPanel />
        <VariablesPanel />
      </div>
      <div className="logic-center">
        <div className="logic-toolbar">
          <button className={`btn ${running ? 'live-on' : 'primary'}`} onClick={() => (running ? logicEngine().stop() : logicEngine().start())}>
            {running ? (
              <>
                <Icon.stop /> Arrêter la logique
              </>
            ) : (
              <>
                <Icon.play /> Démarrer la logique
              </>
            )}
          </button>
          {running && (
            <span className="logic-running">
              <span className="lamp red" /> En marche
            </span>
          )}
          <span className="grow" />
          <MacroButton />
          <label className="logic-toggle" data-tip="Affiche sur les câbles les valeurs qui circulent">
            <input type="checkbox" className="check" checked={useLogicUI((s) => s.debug)} onChange={(e) => useLogicUI.setState({ debug: e.target.checked })} />
            Débogueur
          </label>
          <button className="icon-btn" data-tip="Tout afficher" onClick={() => window.dispatchEvent(new Event('incruste:logic-fit'))}>
            <Icon.fit />
          </button>
        </div>
        {graph ? (
          <NodeCanvas graph={graph} />
        ) : (
          <div className="node-canvas">
            <div className="node-empty">
              <p>Aucune logique dans ce projet.</p>
              <button className="btn primary" onClick={() => addGraph('Logique')}>
                Créer une logique
              </button>
            </div>
          </div>
        )}
        <div className="logic-bottom">
          <div className="logic-tabs">
            <button className={bottom === 'log' ? 'on' : ''} onClick={() => useLogicUI.setState({ bottom: 'log' })}>
              Journal des événements
            </button>
            <button className={bottom === 'moderation' ? 'on' : ''} onClick={() => useLogicUI.setState({ bottom: 'moderation' })}>
              Modération {modCount > 0 && <span className="badge">{modCount}</span>}
            </button>
          </div>
          {bottom === 'log' ? <LogList /> : <ModerationList />}
        </div>
      </div>
      <Panel title={node ? 'Propriétés du nœud' : 'Propriétés'} className="logic-right">
        {node ? (
          <NodeProps node={node} />
        ) : selected.length > 1 ? (
          <div className="empty">{selected.length} nœuds sélectionnés. Tu peux les enregistrer comme macro (barre du haut) ou les supprimer (Suppr).</div>
        ) : (
          <LogicHelp />
        )}
      </Panel>
    </div>
  );
}

function LogicHelp() {
  return (
    <div className="logic-help">
      <p>
        <b>Principe :</b> un message part d'un déclencheur et suit les câbles. Chaque nœud le transforme, le filtre ou agit (afficher un synthé, écrire une variable…).
      </p>
      <ul>
        <li>Glisse un nœud depuis la bibliothèque.</li>
        <li>Tire un câble d'une sortie (droite) vers une entrée (gauche).</li>
        <li>Clic sur un câble puis Suppr pour le retirer.</li>
        <li>Maj + glisser pour sélectionner plusieurs nœuds.</li>
        <li>Molette pour zoomer, glisser le fond pour se déplacer.</li>
        <li>
          Dans un texte de synthé, <code>{'{{nom}}'}</code> affiche une variable.
        </li>
      </ul>
      <p className="hint">Les connecteurs sont en Simulation par défaut : tout se teste sans compte ni connexion, et l'aperçu façon direct se règle dans la Séquence.</p>
    </div>
  );
}

function GraphsPanel() {
  const graphs = useStore((s) => s.project.logic) ?? [];
  const graphId = useLogicUI((s) => s.graphId);
  const cur = graphOf(useStore.getState().project, graphId);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Panel
      title="Logiques"
      className="logic-graphs"
      actions={
        <button className="icon-btn" data-tip="Nouvelle logique" onClick={() => addGraph()}>
          <Icon.plus />
        </button>
      }
    >
      {graphs.map((g) => (
        <div key={g.id} className={`list-item ${cur?.id === g.id ? 'selected' : ''}`} onClick={() => useLogicUI.setState({ graphId: g.id, selected: [], wire: null })} onDoubleClick={() => setEditing(g.id)}>
          <input
            type="checkbox"
            className="check"
            checked={g.enabled}
            title={g.enabled ? 'Active : tourne quand la logique est démarrée' : 'Désactivée'}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateGraph(g.id, { enabled: e.target.checked })}
          />
          {editing === g.id ? (
            <input
              className="text-input"
              autoFocus
              defaultValue={g.name}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              onBlur={(e) => {
                updateGraph(g.id, { name: e.target.value || g.name });
                setEditing(null);
              }}
            />
          ) : (
            <span className="grow ellipsis">{g.name}</span>
          )}
          <span className="muted small">{g.nodes.length}</span>
          <button
            className="icon-btn ghost"
            data-tip="Supprimer cette logique"
            onClick={(e) => {
              e.stopPropagation();
              deleteGraph(g.id);
            }}
          >
            <Icon.trash />
          </button>
        </div>
      ))}
      {graphs.length === 0 && <div className="empty">Aucune logique.</div>}
    </Panel>
  );
}

function LibraryPanel() {
  const macros = useStore((s) => s.project.macros) ?? [];
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const match = (s: string) => !query || s.toLowerCase().includes(query);
  return (
    <Panel title="Nœuds" className="logic-lib">
      <input className="text-input lib-search" placeholder="Rechercher un nœud…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <div className="logic-lib-list">
        {FAMILIES.map((f) => {
          const items = NODES.filter((n) => n.family === f.id && (match(n.label) || match(n.description)));
          if (!items.length) return null;
          return (
            <div key={f.id} className="lib-group">
              <div className="lib-group-title" style={{ color: f.color }}>
                {f.label}
              </div>
              {items.map((n) => (
                <div
                  key={n.type}
                  className="lib-node"
                  draggable
                  title={n.description}
                  style={{ ['--fam' as string]: f.color }}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(NODE_DND, n.type);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <span className="lnode-dot" />
                  {n.label}
                  {n.connector && <span className="tag">Connecteur</span>}
                </div>
              ))}
            </div>
          );
        })}
        {macros.filter((m) => match(m.name)).length > 0 && (
          <div className="lib-group">
            <div className="lib-group-title">Macros</div>
            {macros
              .filter((m) => match(m.name))
              .map((m) => (
                <div key={m.id} className="lib-node macro" draggable onDragStart={(e) => e.dataTransfer.setData(MACRO_DND, m.id)} onDoubleClick={() => insertMacro(m.id, 80, 80)}>
                  <span className="lnode-dot" />
                  <span className="grow ellipsis">{m.name}</span>
                  <span className="muted small">{m.nodes.length} nœuds</span>
                  <button className="icon-btn ghost" data-tip="Supprimer la macro" onClick={() => deleteMacro(m.id)}>
                    <Icon.trash />
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function VariablesPanel() {
  const vars = useStore((s) => s.project.variables) ?? [];
  const live = useLogic((s) => s.vars);
  const running = useLogic((s) => s.running);
  return (
    <Panel
      title="Variables"
      className="logic-vars"
      actions={
        <button className="icon-btn" data-tip="Nouvelle variable" onClick={() => addVariable()}>
          <Icon.plus />
        </button>
      }
    >
      {vars.map((v) => (
        <div key={v.id} className="var-row">
          <input className="text-input mono" value={v.name} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => updateVariable(v.id, { name: e.target.value.replace(/[{}]/g, '') }, `vn:${v.id}`)} />
          <input
            className="text-input"
            value={running ? (live[v.name] ?? v.value) : v.value}
            readOnly={running}
            title={running ? 'Valeur en direct (lecture seule pendant que la logique tourne)' : 'Valeur de départ'}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={(e) => updateVariable(v.id, { value: e.target.value }, `vv:${v.id}`)}
          />
          <button className="icon-btn ghost" data-tip="Supprimer" onClick={() => deleteVariable(v.id)}>
            <Icon.trash />
          </button>
        </div>
      ))}
      {vars.length === 0 && <div className="empty">Pas de variable. Dans un texte, {'{{nom}}'} affiche sa valeur.</div>}
    </Panel>
  );
}

function MacroButton() {
  const count = useLogicUI((s) => s.selected.length);
  const [naming, setNaming] = useState(false);
  if (!count) return null;
  if (naming)
    return (
      <input
        className="text-input macro-name"
        autoFocus
        placeholder="Nom de la macro, puis Entrée"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            const v = (e.target as HTMLInputElement).value.trim();
            if (v) saveMacro(v);
            setNaming(false);
          } else if (e.key === 'Escape') setNaming(false);
        }}
        onBlur={() => setNaming(false)}
      />
    );
  return (
    <button className="btn small" onClick={() => setNaming(true)}>
      Enregistrer {count} nœud{count > 1 ? 's' : ''} en macro
    </button>
  );
}

// ---- Propriétés d'un nœud

function NodeProps({ node }: { node: LogicNode }) {
  const def = nodeDef(node.type)!;
  const running = useLogic((s) => s.running);
  const status = useLogic((s) => s.status[node.id]);
  const shown = def.params.filter((p) => !p.when || p.when(node.params));
  return (
    <div className="node-props">
      <p className="node-desc">{def.description}</p>
      <Row label="Titre">
        <TextInput value={node.title ?? ''} placeholder={def.label} onChange={(v) => updateNode(node.id, { title: v || undefined }, `nt:${node.id}`)} />
      </Row>
      {shown.map((p) => (
        <ParamField key={p.key} node={node} param={p} />
      ))}
      {running && status && <div className="node-status">État : {status}</div>}
      {def.connector && <ConnectorTools node={node} />}
      <div className="node-ports-info muted small">
        Entrées : {def.inputs.map((i) => i.label).join(', ') || 'aucune'} · Sorties : {def.outputs.map((o) => o.label).join(', ') || 'aucune'}
      </div>
    </div>
  );
}

function ParamField({ node, param: p }: { node: LogicNode; param: NodeParam }) {
  const value = node.params[p.key];
  const set = (v: unknown, c?: string) => updateParams(node.id, { [p.key]: v }, c);
  const project = useStore((s) => s.project);
  const key = `np:${node.id}:${p.key}`;
  let field: React.ReactNode;
  switch (p.type) {
    case 'text':
      field = <TextInput value={String(value ?? '')} onChange={(v) => set(v, key)} />;
      break;
    case 'textarea':
      field = <TextInput multiline value={String(value ?? '')} onChange={(v) => set(v, key)} />;
      break;
    case 'number':
      field = (
        <input
          className="text-input mono"
          type="number"
          value={Number(value ?? 0)}
          min={p.min}
          step={p.step ?? 1}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => set(e.target.value === '' ? 0 : Number(e.target.value), key)}
        />
      );
      break;
    case 'select':
      field = (
        <select className="select" value={String(value)} onChange={(e) => set(e.target.value)}>
          {p.options!.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      );
      break;
    case 'bool':
      field = <input type="checkbox" className="check" checked={!!value} onChange={(e) => set(e.target.checked)} />;
      break;
    case 'item':
      field = (
        <select className="select" value={String(value ?? '')} onChange={(e) => set(e.target.value)}>
          <option value="">— choisir —</option>
          {project.rundown.map((r, i) => (
            <option key={r.id} value={r.id}>
              {String(i + 1).padStart(2, '0')} · {r.label}
            </option>
          ))}
        </select>
      );
      break;
    case 'variable':
      field = (
        <select
          className="select"
          value={String(value ?? '')}
          onChange={(e) => {
            if (e.target.value === '__new') set(addVariable());
            else set(e.target.value);
          }}
        >
          <option value="">— choisir —</option>
          {(project.variables ?? []).map((v) => (
            <option key={v.id} value={v.name}>
              {v.name}
            </option>
          ))}
          <option value="__new">+ Nouvelle variable</option>
        </select>
      );
      break;
    case 'key':
      field = <KeyCapture value={String(value ?? '')} onChange={(v) => set(v)} />;
      break;
    case 'file':
      field = (
        <span className="file-field">
          <span className="ellipsis mono small" title={String(value || '')}>
            {String(value || 'aucun fichier').split(/[\\/]/).pop()}
          </span>
          <button
            className="btn small"
            disabled={!window.incruste?.logic}
            onClick={async () => {
              const f = await window.incruste?.logic?.chooseFile();
              if (f) set(f);
            }}
          >
            Choisir…
          </button>
        </span>
      );
      break;
    case 'mapping':
      return <MappingField node={node} />;
  }
  return (
    <>
      <Row label={p.label}>{field}</Row>
      {p.hint && <p className="hint param-hint">{p.hint}</p>}
    </>
  );
}

function KeyCapture({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [wait, setWait] = useState(false);
  return (
    <button
      className={`btn small key-capture ${wait ? 'on' : ''}`}
      onClick={() => setWait(true)}
      onBlur={() => setWait(false)}
      onKeyDown={(e) => {
        if (!wait) return;
        e.preventDefault();
        e.stopPropagation();
        onChange(e.key);
        setWait(false);
      }}
    >
      {wait ? 'Appuie sur une touche…' : value || 'Choisir'}
    </button>
  );
}

/** Correspondance champs du synthé ← modèle de texte. */
function MappingField({ node }: { node: LogicNode }) {
  const project = useStore((s) => s.project);
  const item = project.rundown.find((r) => r.id === node.params.item);
  const scene = item && project.scenes.find((s) => s.id === item.sceneId);
  const map = (node.params.fields ?? {}) as Record<string, string>;
  if (!scene) return <p className="hint">Choisis d'abord un élément du conducteur.</p>;
  const layers = scene.layers.filter((l) => l.editable && l.kind === 'text');
  return (
    <div className="mapping">
      <div className="mapping-title">Champs du synthé</div>
      {layers.length === 0 && <p className="hint">Ce synthé n'a pas de champ modifiable.</p>}
      {layers.map((l) => (
        <Row key={l.id} label={l.kind === 'text' ? l.fieldName || l.name : l.name}>
          <TextInput value={map[l.id] ?? ''} placeholder="ne pas changer" onChange={(v) => updateParams(node.id, { fields: { ...map, [l.id]: v } }, `map:${node.id}:${l.id}`)} />
        </Row>
      ))}
      <p className="hint">
        {'{author}'} auteur, {'{text}'} commentaire, {'{initials}'} initiales, {'{value}'} valeur reçue, {'{{variable}}'}. {'{text|90}'} tronque à 90 caractères, {'{author|maj}'} en majuscules.
      </p>
    </div>
  );
}

function ConnectorTools({ node }: { node: LogicNode }) {
  const running = useLogic((s) => s.running);
  const [author, setAuthor] = useState('');
  const [text, setText] = useState('');
  const real = node.params.mode === 'real';
  if (real) return <FacebookAccountForm />;
  if (node.type !== 'fbComments') return null;
  return (
    <div className="connector-box">
      <div className="mapping-title">Tester avec un commentaire</div>
      <Row label="Auteur">
        <TextInput value={author} placeholder="Au hasard" onChange={setAuthor} />
      </Row>
      <Row label="Texte">
        <TextInput multiline value={text} placeholder="Au hasard" onChange={setText} />
      </Row>
      <div className="row-actions">
        <button
          className="btn small primary"
          disabled={!running}
          onClick={() => {
            logicEngine().inject(node.id, makeTestComment(author, text));
            setText('');
          }}
        >
          Envoyer
        </button>
        {!running && <span className="muted small">Démarre la logique pour envoyer.</span>}
      </div>
    </div>
  );
}

function makeTestComment(author: string, text: string): SocialComment {
  const o: Partial<SocialComment> = {};
  if (author.trim()) o.author = author.trim();
  if (text.trim()) o.text = text.trim();
  return makeComment(true, o);
}

function FacebookAccountForm() {
  const [acc, setAcc] = useState(facebookAccount);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = (a: typeof acc) => {
    setAcc(a);
    saveFacebookAccount(a);
  };
  return (
    <div className="connector-box">
      <div className="mapping-title">Compte Facebook (cet ordinateur)</div>
      <Row label="Page (ID)">
        <TextInput value={acc.pageId} placeholder="ID ou nom de la Page" onChange={(v) => save({ ...acc, pageId: v })} />
      </Row>
      <Row label="Jeton">
        <input className="text-input" type="password" value={acc.token} placeholder="Jeton d'accès de la Page" onKeyDown={(e) => e.stopPropagation()} onChange={(e) => save({ ...acc, token: e.target.value })} />
      </Row>
      <div className="row-actions">
        <button
          className="btn small"
          disabled={busy || !acc.token || !window.incruste?.logic}
          onClick={async () => {
            setBusy(true);
            const r = await window.incruste!.logic!.socialTest({ pageId: acc.pageId, token: acc.token });
            setBusy(false);
            setResult(r.ok ? `Page « ${r.page} » · ${r.lives?.length ? `direct en cours : ${r.lives.map((l) => l.title).join(', ')}` : 'aucun direct en cours'}` : `Échec : ${r.error}`);
          }}
        >
          {busy ? 'Test…' : 'Tester la connexion'}
        </button>
      </div>
      {result && <p className="hint">{result}</p>}
      <p className="hint">
        Le jeton reste sur cet ordinateur et n'est jamais enregistré dans le projet. Il faut un jeton de Page avec les autorisations de lecture des directs (application Meta en mode développement).
      </p>
    </div>
  );
}

// ---- Journal et modération

function LogList() {
  const log = useLogic((s) => s.log);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  }, [log]);
  return (
    <div className="log-list" ref={ref}>
      {log.length === 0 && <div className="empty">Démarre la logique : chaque message qui circule s'inscrit ici.</div>}
      {log.map((l) => (
        <div
          key={l.id}
          className={`log-row ${l.level}`}
          onClick={() => {
            if (l.node) useLogicUI.setState({ selected: [l.node], wire: null });
          }}
        >
          <span className="mono muted">{new Date(l.at).toLocaleTimeString('fr-FR')}</span>
          <span className="log-node ellipsis">
            {l.title}
            {l.port && <span className="muted"> › {l.port}</span>}
          </span>
          <span className="ellipsis">{l.text}</span>
        </div>
      ))}
    </div>
  );
}

export function ModerationList({ compact = false }: { compact?: boolean }) {
  const items = useLogic((s) => s.moderation);
  const running = useLogic((s) => s.running);
  return (
    <div className={`moderation ${compact ? 'compact' : ''}`}>
      {items.length > 0 && (
        <div className="moderation-actions">
          <span className="muted small">{items.length} en attente</span>
          <span className="grow" />
          <button className="btn small" onClick={() => items.forEach((m) => logicEngine().moderate(m.id, false))}>
            Tout refuser
          </button>
          <button className="btn small primary" onClick={() => items.forEach((m) => logicEngine().moderate(m.id, true))}>
            Tout valider
          </button>
        </div>
      )}
      <div className="moderation-list">
        {items.length === 0 && <div className="empty">{running ? 'Aucun message en attente de validation.' : 'Démarre la logique : les messages à valider arriveront ici.'}</div>}
        {[...items].reverse().map((m) => (
          <ModerationRow key={m.id} m={m} />
        ))}
      </div>
    </div>
  );
}

function ModerationRow({ m }: { m: ModerationEntry }) {
  const c = m.value as Partial<SocialComment>;
  const isComment = c && typeof c === 'object' && 'text' in c;
  return (
    <div className="mod-row">
      {isComment ? (
        <>
          <span className="avatar" style={{ background: c.color }}>
            {c.initials}
          </span>
          <span className="mod-text">
            <b>{c.author}</b>
            <span>{c.text || <i className="muted">(vide)</i>}</span>
          </span>
        </>
      ) : (
        <span className="mod-text">{show(m.value, 160)}</span>
      )}
      <button className="icon-btn mod-no" data-tip="Refuser" onClick={() => logicEngine().moderate(m.id, false)}>
        ✕
      </button>
      <button className="icon-btn mod-ok" data-tip="Valider : passe à l'antenne" onClick={() => logicEngine().moderate(m.id, true)}>
        ✓
      </button>
    </div>
  );
}
