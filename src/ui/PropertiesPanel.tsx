import { useRef, useSyncExternalStore } from 'react';
import { evalProp, getProp, uid } from '../model/anim';
import { FONT_EXT, familyFromFile, familyStack, fontAvailable, fontsVersion, onFontsChange, primaryFamily } from '../render/fonts';
import { EFFECTS, UNIVERSES, effectDef, type ParamDef } from '../model/effects';
import { PRESETS } from '../model/presets';
import { formatTime } from '../model/anim';
import type { AnimPropName, Effect, Layer, MediaLayer, PropPath, RectLayer, TextLayer } from '../model/types';
import { PROP_LABELS } from '../model/types';
import { currentScene, useStore } from '../store';
import { Diamond, Icon } from './icons';
import { ColorInput, Panel, Row, ScrubNumber, Section, TextInput } from './widgets';

const FONTS = [
  { label: 'Inter', value: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { label: 'Système', value: 'system-ui, "Segoe UI", sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Impact', value: 'Impact, "Arial Black", sans-serif' },
  { label: 'Monospace', value: 'ui-monospace, Consolas, monospace' },
];

export interface NumUI {
  step?: number;
  suffix?: string;
  min?: number;
  max?: number;
  decimals?: number;
}

export const PROP_UI: Record<AnimPropName, NumUI> = {
  x: { step: 1, suffix: 'px' },
  y: { step: 1, suffix: 'px' },
  scale: { step: 0.5, suffix: '%', min: 0 },
  rotation: { step: 0.5, suffix: '°', decimals: 1 },
  opacity: { step: 0.5, suffix: '%', min: 0, max: 100 },
  width: { step: 1, suffix: 'px', min: 0 },
  height: { step: 1, suffix: 'px', min: 0 },
  blur: { step: 0.2, suffix: 'px', min: 0, decimals: 1 },
  volume: { step: 0.5, suffix: '%', min: 0, max: 100 },
};

export function propsFor(l: Layer): AnimPropName[] {
  if (l.kind === 'audio') return ['volume'];
  const base: AnimPropName[] = ['x', 'y', 'scale', 'rotation', 'opacity'];
  if (l.kind !== 'text') base.push('width', 'height');
  if (l.kind === 'video') base.push('volume');
  return base;
}

/** Toutes les lignes animables d'un calque : transformations, flou, puis paramètres d'effets. */
export function animRows(l: Layer): { path: PropPath; label: string; ui: NumUI }[] {
  const names = l.kind === 'audio' ? propsFor(l) : [...propsFor(l), 'blur' as AnimPropName];
  const rows: { path: PropPath; label: string; ui: NumUI }[] = names.map((n) => ({
    path: n,
    label: PROP_LABELS[n],
    ui: PROP_UI[n],
  }));
  for (const fx of l.effects ?? []) {
    const def = effectDef(fx.type);
    if (!def) continue;
    for (const pd of def.params) rows.push({ path: `fx:${fx.id}:${pd.key}`, label: `${def.label} › ${pd.label}`, ui: pd });
  }
  return rows;
}

/** Bouton losange : ajoute/retire une image clé à l'instant courant. */
export function KeyToggle({ layer, path }: { layer: Layer; path: PropPath }) {
  const time = useStore((s) => s.time);
  const toggleKey = useStore((s) => s.toggleKey);
  const pr = getProp(layer, path);
  if (!pr) return null;
  const animated = pr.keys.length > 0;
  const onKey = pr.keys.some((k) => k.t === time);
  return (
    <button
      className={`key-toggle ${animated ? 'animated' : ''} ${onKey ? 'on' : ''}`}
      data-tip={onKey ? 'Retirer l’image clé' : 'Ajouter une image clé ici'}
      onClick={() => toggleKey(layer.id, path)}
    >
      <Diamond filled={onKey} />
    </button>
  );
}

export function AnimRow({ layer, path, label, ui }: { layer: Layer; path: PropPath; label: string; ui: NumUI }) {
  const time = useStore((s) => s.time);
  const setPropValue = useStore((s) => s.setPropValue);
  const pr = getProp(layer, path);
  if (!pr) return null;
  return (
    <Row
      label={
        <>
          <KeyToggle layer={layer} path={path} />
          {label}
        </>
      }
    >
      <ScrubNumber
        value={evalProp(pr, time)}
        step={ui.step ?? 1}
        min={ui.min}
        max={ui.max}
        suffix={ui.suffix}
        decimals={ui.decimals}
        onChange={(nv) => setPropValue(layer.id, path, nv, `prop:${layer.id}:${path}`)}
      />
    </Row>
  );
}

function BaseRow({ layer, name }: { layer: Layer; name: AnimPropName }) {
  return <AnimRow layer={layer} path={name} label={PROP_LABELS[name]} ui={PROP_UI[name]} />;
}

function SceneProps() {
  const scene = useStore(currentScene);
  const updateScene = useStore((s) => s.updateScene);
  const fps = scene.fps;
  return (
    <>
      <Section title="Synthé">
        <Row label="Nom">
          <TextInput value={scene.name} onChange={(v) => updateScene({ name: v }, 'scene-name')} />
        </Row>
        <Row label="Format">
          <select
            className="select"
            value={`${scene.width}x${scene.height}`}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number);
              updateScene({ width: w, height: h });
            }}
          >
            <option value="1920x1080">16:9 · 1920×1080</option>
            <option value="3840x2160">16:9 · 3840×2160 (4K)</option>
            <option value="1080x1920">9:16 · 1080×1920</option>
            <option value="1080x1080">1:1 · 1080×1080</option>
            <option value="1080x1350">4:5 · 1080×1350</option>
          </select>
        </Row>
        <Row label="Images/s">
          <select className="select" value={fps} onChange={(e) => updateScene({ fps: Number(e.target.value) })}>
            {[25, 30, 50, 60].map((f) => (
              <option key={f} value={f}>
                {f} i/s
              </option>
            ))}
          </select>
        </Row>
        <Row label="Durée">
          <ScrubNumber value={scene.duration} step={1} min={10} suffix="im." onChange={(v) => updateScene({ duration: Math.round(v) }, 'dur')} />
        </Row>
      </Section>
      <Section title="Phases">
        <div className="phase-legend">
          <span className="phase-chip in">Entrée</span>
          <span className="phase-chip loop">Boucle</span>
          <span className="phase-chip out">Sortie</span>
        </div>
        <Row label="Fin de l'entrée">
          <ScrubNumber value={scene.inEnd} min={0} max={scene.outStart} suffix="im." onChange={(v) => updateScene({ inEnd: Math.round(v) }, 'inEnd')} />
        </Row>
        <Row label="Début de la sortie">
          <ScrubNumber
            value={scene.outStart}
            min={scene.inEnd}
            max={scene.duration}
            suffix="im."
            onChange={(v) => updateScene({ outStart: Math.round(v) }, 'outStart')}
          />
        </Row>
        <p className="hint">À l'antenne, le synthé joue l'Entrée, tourne en Boucle tant qu'il est affiché, puis joue la Sortie quand tu le retires.</p>
      </Section>
    </>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Choix de la police : polices du projet (embarquées dans le paquet), polices standard, import d'un fichier. */
function FontPicker({ layer }: { layer: TextLayer }) {
  const fonts = useStore((s) => s.project.fonts) ?? [];
  const updateLayer = useStore((s) => s.updateLayer);
  const addFont = useStore((s) => s.addFont);
  const input = useRef<HTMLInputElement>(null);
  // Redessine quand une police finit de charger (l'avertissement peut disparaître).
  useSyncExternalStore(onFontsChange, fontsVersion);
  const family = primaryFamily(layer.fontFamily);
  const known = fonts.some((f) => familyStack(f.family) === layer.fontFamily) || FONTS.some((f) => f.value === layer.fontFamily);
  const embedded = fonts.some((f) => f.family === family);
  const missing = !embedded && !fontAvailable(family);

  const importFont = async (file: File) => {
    if (!FONT_EXT.test(file.name)) {
      useStore.getState().set({ status: `Format de police non pris en charge : ${file.name} (TTF, OTF, WOFF ou WOFF2)` });
      return;
    }
    const path = window.incruste?.pathForFile?.(file) || undefined;
    let src: string | undefined;
    if (path) window.incruste?.output.allowMedia?.(path);
    else src = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as string);
      fr.readAsDataURL(file);
    });
    const fam = familyFromFile(file.name);
    addFont({ id: uid('font'), family: fam, fileName: file.name, mediaPath: path, src });
    updateLayer(layer.id, { fontFamily: familyStack(fam) });
  };

  return (
    <>
      <Row label="Police">
        <div className="font-row">
          <select className="select" value={layer.fontFamily} onChange={(e) => updateLayer(layer.id, { fontFamily: e.target.value })}>
            {fonts.length > 0 && (
              <optgroup label="Polices du projet">
                {fonts.map((f) => (
                  <option key={f.id} value={familyStack(f.family)}>
                    {f.family}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Standard">
              {FONTS.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </optgroup>
            {!known && (
              <option value={layer.fontFamily}>
                {family}
                {missing ? ' (introuvable)' : ''}
              </option>
            )}
          </select>
          <button className="icon-btn" data-tip="Importer une police (TTF, OTF, WOFF) : elle sera embarquée dans le paquet" onClick={() => input.current?.click()}>
            <Icon.plus />
          </button>
          <input
            ref={input}
            type="file"
            accept=".ttf,.otf,.woff,.woff2,font/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) importFont(f);
            }}
          />
        </div>
      </Row>
      {missing && (
        <div className="font-warn">
          La police « {family} » n'est pas installée sur cet ordinateur : le texte utilise une police de remplacement. Importe le fichier de la police avec le bouton +.
        </div>
      )}
    </>
  );
}

function TextProps({ layer }: { layer: TextLayer }) {
  const updateLayer = useStore((s) => s.updateLayer);
  const up = (p: Partial<TextLayer>, c?: string) => updateLayer(layer.id, p, c);
  return (
    <Section title="Texte">
      <TextInput multiline value={layer.text} onChange={(v) => up({ text: v }, `text:${layer.id}`)} />
      <FontPicker layer={layer} />
      <Row label="Graisse">
        <select className="select" value={layer.fontWeight} onChange={(e) => up({ fontWeight: e.target.value as TextLayer['fontWeight'] })}>
          {(
            [
              ['400', 'Normal'],
              ['500', 'Medium'],
              ['600', 'Semi-gras'],
              ['700', 'Gras'],
              ['800', 'Extra-gras'],
              ['900', 'Noir'],
            ] as const
          ).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Taille">
        <ScrubNumber value={layer.fontSize} min={4} suffix="px" onChange={(v) => up({ fontSize: Math.round(v) }, `fs:${layer.id}`)} />
      </Row>
      <Row label="Interlettre">
        <ScrubNumber value={layer.letterSpacing} step={0.1} decimals={1} suffix="px" onChange={(v) => up({ letterSpacing: v }, `ls:${layer.id}`)} />
      </Row>
      <Row label="Interligne">
        <ScrubNumber
          value={layer.lineHeight ?? 1.2}
          step={0.01}
          decimals={2}
          min={0.6}
          max={3}
          suffix="×"
          onChange={(v) => up({ lineHeight: v }, `lh:${layer.id}`)}
        />
      </Row>
      <Row label="Alignement">
        <Seg
          value={layer.align ?? 'left'}
          options={[
            ['left', 'Gauche'],
            ['center', 'Centre'],
            ['right', 'Droite'],
          ]}
          onChange={(v) => up({ align: v })}
        />
      </Row>
      <Row label="Largeur max">
        <ScrubNumber value={layer.maxWidth ?? 0} min={0} suffix={layer.maxWidth ? 'px' : '(libre)'} onChange={(v) => up({ maxWidth: Math.round(v) }, `mw:${layer.id}`)} />
      </Row>
      <Row label="Couleur">
        <ColorInput value={layer.color} onChange={(v) => up({ color: v }, `color:${layer.id}`)} />
      </Row>
      <Row label="Majuscules">
        <input type="checkbox" className="check" checked={layer.uppercase} onChange={(e) => up({ uppercase: e.target.checked })} />
      </Row>
      <p className="hint">Avec une largeur max, un nom trop long rétrécit tout seul pour tenir dans le bandeau.</p>
    </Section>
  );
}

function ShapeProps({ layer }: { layer: RectLayer }) {
  const updateLayer = useStore((s) => s.updateLayer);
  const up = (p: Partial<RectLayer>, c?: string) => updateLayer(layer.id, p, c);
  const fill = layer.fill ?? 'solid';
  return (
    <Section title="Forme">
      <Row label="Type">
        <Seg
          value={layer.shape ?? 'rect'}
          options={[
            ['rect', 'Rectangle'],
            ['ellipse', 'Ellipse'],
          ]}
          onChange={(v) => up({ shape: v })}
        />
      </Row>
      <BaseRow layer={layer} name="width" />
      <BaseRow layer={layer} name="height" />
      <Row label="Remplissage">
        <Seg
          value={fill}
          options={[
            ['solid', 'Uni'],
            ['linear', 'Dégradé'],
          ]}
          onChange={(v) => up({ fill: v, color2: layer.color2 ?? '#2b2d33' })}
        />
      </Row>
      <Row label={fill === 'linear' ? 'Couleur 1' : 'Couleur'}>
        <ColorInput value={layer.color} onChange={(v) => up({ color: v }, `color:${layer.id}`)} />
      </Row>
      {fill === 'linear' && (
        <>
          <Row label="Couleur 2">
            <ColorInput value={layer.color2 ?? '#2b2d33'} onChange={(v) => up({ color2: v }, `color2:${layer.id}`)} />
          </Row>
          <Row label="Angle">
            <ScrubNumber value={layer.gradAngle ?? 90} suffix="°" onChange={(v) => up({ gradAngle: Math.round(v) }, `ga:${layer.id}`)} />
          </Row>
        </>
      )}
      {(layer.shape ?? 'rect') === 'rect' && (
        <Row label="Arrondi">
          <ScrubNumber value={layer.radius} min={0} suffix="px" onChange={(v) => up({ radius: Math.round(v) }, `rad:${layer.id}`)} />
        </Row>
      )}
      <Row label="Trait">
        <ScrubNumber value={layer.strokeWidth ?? 0} min={0} step={0.2} decimals={1} suffix="px" onChange={(v) => up({ strokeWidth: v }, `sw:${layer.id}`)} />
      </Row>
      {(layer.strokeWidth ?? 0) > 0 && (
        <Row label="Couleur du trait">
          <ColorInput value={layer.strokeColor ?? '#ffffff'} onChange={(v) => up({ strokeColor: v }, `sc:${layer.id}`)} />
        </Row>
      )}
    </Section>
  );
}

function MediaSection({ layer }: { layer: MediaLayer }) {
  const scene = useStore(currentScene);
  const updateLayer = useStore((s) => s.updateLayer);
  const time = useStore((s) => s.time);
  const up = (p: Partial<MediaLayer>, c?: string) => updateLayer(layer.id, p as Partial<Layer>, c);
  const isMov = /\.mov$/i.test(layer.fileName);
  return (
    <Section title={layer.kind === 'video' ? 'Vidéo' : 'Son'}>
      <Row label="Fichier">
        <span className="file-name" data-tip={layer.mediaPath ?? layer.fileName}>
          {layer.fileName}
        </span>
      </Row>
      <Row label="Durée">
        <span className="mono small">{layer.mediaDuration ? `${layer.mediaDuration.toFixed(2)} s` : 'inconnue'}</span>
      </Row>
      {layer.kind === 'video' && (
        <>
          <BaseRow layer={layer} name="width" />
          <BaseRow layer={layer} name="height" />
        </>
      )}
      <Row label="Démarre à">
        <ScrubNumber
          value={layer.startFrame}
          min={0}
          max={scene.duration}
          suffix={`im. (${formatTime(layer.startFrame, scene.fps).slice(3)})`}
          onChange={(v) => up({ startFrame: Math.round(v) }, `sf:${layer.id}`)}
        />
      </Row>
      <Row label="">
        <button className="btn small" onClick={() => up({ startFrame: time })}>
          Démarrer à la tête de lecture
        </button>
      </Row>
      <BaseRow layer={layer} name="volume" />
      <Row label="En boucle">
        <input type="checkbox" className="check" checked={layer.loop} onChange={(e) => up({ loop: e.target.checked })} />
      </Row>
      {layer.kind === 'video' && (
        <Row label="Couper le son">
          <input type="checkbox" className="check" checked={layer.muted} onChange={(e) => up({ muted: e.target.checked } as Partial<MediaLayer>)} />
        </Row>
      )}
      {layer.kind === 'video' && isMov && (
        <p className="hint mask-hint">
          Ce .mov n'a pas été converti et risque de ne pas s'afficher. Réimporte-le depuis l'application de bureau : les MOV et AVI y sont convertis automatiquement, transparence comprise.
        </p>
      )}
      <p className="hint">
        {layer.kind === 'video'
          ? 'Les WebM avec canal alpha gardent leur transparence. À l’antenne, la vidéo démarre quand le synthé entre.'
          : 'À l’antenne, le son démarre quand le synthé entre (plus le décalage « Démarre à »). Il sort aussi dans OBS / vMix.'}
      </p>
    </Section>
  );
}

function EffectCard({ layer, fx, index, count }: { layer: Layer; fx: Effect; index: number; count: number }) {
  const updateEffect = useStore((s) => s.updateEffect);
  const removeEffect = useStore((s) => s.removeEffect);
  const moveEffect = useStore((s) => s.moveEffect);
  const def = effectDef(fx.type);
  if (!def) return null;
  return (
    <div className={`fx-card ${fx.enabled ? '' : 'off'}`}>
      <div className="fx-head">
        <input
          type="checkbox"
          className="check"
          checked={fx.enabled}
          data-tip={fx.enabled ? 'Désactiver' : 'Activer'}
          onChange={(e) => updateEffect(layer.id, fx.id, { enabled: e.target.checked })}
        />
        <span className="grow">
          {def.label} <span className="muted small">· {def.universe}</span>
        </span>
        <button className="icon-btn" disabled={index === 0} data-tip="Monter" onClick={() => moveEffect(layer.id, fx.id, -1)}>
          ↑
        </button>
        <button className="icon-btn" disabled={index === count - 1} data-tip="Descendre" onClick={() => moveEffect(layer.id, fx.id, 1)}>
          ↓
        </button>
        <button className="icon-btn" data-tip="Retirer l'effet" onClick={() => removeEffect(layer.id, fx.id)}>
          <Icon.trash />
        </button>
      </div>
      {fx.enabled &&
        def.params.map((pd: ParamDef) => <AnimRow key={pd.key} layer={layer} path={`fx:${fx.id}:${pd.key}`} label={pd.label} ui={pd} />)}
      {fx.enabled &&
        def.colors.map((c) => (
          <Row key={c.key} label={c.label}>
            <ColorInput
              value={fx.colors[c.key] ?? c.def}
              onChange={(v) => updateEffect(layer.id, fx.id, { colors: { ...fx.colors, [c.key]: v } }, `fxc:${fx.id}:${c.key}`)}
            />
          </Row>
        ))}
    </div>
  );
}

function EffectsSection({ layer }: { layer: Layer }) {
  const addEffect = useStore((s) => s.addEffect);
  const effects = layer.effects ?? [];
  return (
    <Section
      title={`Effets${effects.length ? ` (${effects.length})` : ''}`}
      right={
        <select
          className="select small"
          value=""
          onChange={(e) => {
            if (e.target.value) addEffect(layer.id, e.target.value);
          }}
        >
          <option value="">+ Ajouter</option>
          {UNIVERSES.map((u) => (
            <optgroup key={u} label={u}>
              {EFFECTS.filter((f) => f.universe === u).map((f) => (
                <option key={f.type} value={f.type}>
                  {f.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      }
    >
      <BaseRow layer={layer} name="blur" />
      {effects.map((fx, i) => (
        <EffectCard key={fx.id} layer={layer} fx={fx} index={i} count={effects.length} />
      ))}
      {effects.length === 0 && <p className="hint">Ajoute un effet, ou glisse-le depuis la Bibliothèque sur un calque. Tous les réglages sont animables.</p>}
    </Section>
  );
}

function MaskSection({ layer }: { layer: Layer }) {
  const scene = useStore(currentScene);
  const updateLayer = useStore((s) => s.updateLayer);
  const select = useStore((s) => s.select);
  const setTool = useStore((s) => s.setTool);
  const maskedBy = scene.layers.filter((l) => l.maskId === layer.id);
  const candidates = scene.layers.filter((l) => l.id !== layer.id);
  return (
    <Section title="Masque">
      {maskedBy.length > 0 && (
        <p className="hint mask-hint">
          Ce calque sert de masque à {maskedBy.map((l) => `« ${l.name} »`).join(', ')} : il n'est pas affiché, il découpe. Anime sa largeur ou sa position pour
          révéler.
        </p>
      )}
      <Row label="Masqué par">
        <select className="select" value={layer.maskId ?? ''} onChange={(e) => updateLayer(layer.id, { maskId: e.target.value || undefined })}>
          <option value="">Aucun</option>
          {candidates.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Row>
      {layer.maskId && (
        <>
          <Row label="Inverser">
            <input type="checkbox" className="check" checked={!!layer.maskInvert} onChange={(e) => updateLayer(layer.id, { maskInvert: e.target.checked })} />
          </Row>
          <Row label="">
            <button className="btn small" onClick={() => select(layer.maskId!)}>
              Sélectionner le masque
            </button>
          </Row>
        </>
      )}
      {!layer.maskId && maskedBy.length === 0 && (
        <Row label="">
          <button className="btn small" onClick={() => setTool('mask')}>
            Outil Masque (M)
          </button>
        </Row>
      )}
    </Section>
  );
}

function PresetsSection({ layer }: { layer: Layer }) {
  const applyPreset = useStore((s) => s.applyPreset);
  return (
    <Section title="Animation rapide">
      <div className="preset-grid">
        {PRESETS.filter((p) => p.group === 'Entrée et sortie').map((p) => (
          <button key={p.id} className="preset-btn" data-tip={p.description} onClick={() => applyPreset(layer.id, p.apply)}>
            {p.label}
          </button>
        ))}
      </div>
      <p className="hint">L'entrée démarre à la tête de lecture si elle est dans la phase Entrée, sinon au début ; la sortie se cale sur le repère de sortie.</p>
    </Section>
  );
}

export function PropertiesPanel() {
  const scene = useStore(currentScene);
  const selectedId = useStore((s) => s.selectedLayerId);
  const updateLayer = useStore((s) => s.updateLayer);
  const layer = scene.layers.find((l) => l.id === selectedId);

  return (
    <Panel title={layer ? `Propriétés · ${layer.name}` : 'Propriétés'} className="props-panel">
      {!layer ? (
        <SceneProps />
      ) : (
        <>
          {layer.kind !== 'audio' && (
          <Section title="Transformation">
            {propsFor(layer)
              .filter((n) => n !== 'width' && n !== 'height')
              .map((n) => (
                <BaseRow key={n} layer={layer} name={n} />
              ))}
            <Row label="Ancrage">
              <div className="anchor-grid">
                {[0, 0.5, 1].map((ay) =>
                  [0, 0.5, 1].map((ax) => (
                    <button
                      key={`${ax}-${ay}`}
                      className={layer.anchorX === ax && layer.anchorY === ay ? 'on' : ''}
                      onClick={() => updateLayer(layer.id, { anchorX: ax, anchorY: ay })}
                    />
                  )),
                )}
              </div>
            </Row>
          </Section>
          )}
          {layer.kind === 'text' && <TextProps layer={layer} />}
          {layer.kind === 'rect' && <ShapeProps layer={layer} />}
          {(layer.kind === 'video' || layer.kind === 'audio') && <MediaSection layer={layer} />}
          {layer.kind === 'image' && (
            <Section title="Image">
              <BaseRow layer={layer} name="width" />
              <BaseRow layer={layer} name="height" />
              <Row label="Fichier">
                <button className="btn small" onClick={() => window.dispatchEvent(new CustomEvent('incruste:replace-image', { detail: { layerId: layer.id } }))}>
                  {layer.src ? 'Remplacer…' : 'Choisir…'}
                </button>
              </Row>
            </Section>
          )}
          {layer.kind !== 'audio' && (
            <>
              <EffectsSection layer={layer} />
              <MaskSection layer={layer} />
              <PresetsSection layer={layer} />
            </>
          )}
          <Section title="Direct">
            <Row label="Modifiable">
              <input
                type="checkbox"
                className="check"
                checked={layer.editable}
                onChange={(e) => updateLayer(layer.id, { editable: e.target.checked, fieldName: layer.fieldName || layer.name })}
              />
            </Row>
            {layer.editable && (
              <Row label="Nom du champ">
                <TextInput value={layer.fieldName ?? ''} onChange={(v) => updateLayer(layer.id, { fieldName: v }, `fn:${layer.id}`)} />
              </Row>
            )}
            <p className="hint">Un calque modifiable apparaît dans le formulaire de la Séquence, pour changer son texte en direct.</p>
          </Section>
        </>
      )}
    </Panel>
  );
}
