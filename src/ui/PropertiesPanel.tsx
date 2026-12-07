import { evalProp } from '../model/anim';
import type { AnimPropName, Layer, TextLayer } from '../model/types';
import { PROP_LABELS } from '../model/types';
import { currentScene, useStore } from '../store';
import { Diamond } from './icons';
import { ColorInput, Panel, Row, ScrubNumber, Section, TextInput } from './widgets';

const FONTS = [
  { label: 'Inter', value: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { label: 'Système', value: 'system-ui, "Segoe UI", sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Impact', value: 'Impact, "Arial Black", sans-serif' },
  { label: 'Monospace', value: 'ui-monospace, Consolas, monospace' },
];

const PROP_UI: Record<AnimPropName, { step: number; suffix?: string; min?: number; max?: number; decimals?: number }> = {
  x: { step: 1, suffix: 'px' },
  y: { step: 1, suffix: 'px' },
  scale: { step: 0.5, suffix: '%', min: 0 },
  rotation: { step: 0.5, suffix: '°', decimals: 1 },
  opacity: { step: 0.5, suffix: '%', min: 0, max: 100 },
  width: { step: 1, suffix: 'px', min: 0 },
  height: { step: 1, suffix: 'px', min: 0 },
  blur: { step: 0.2, suffix: 'px', min: 0, decimals: 1 },
};

export function propsFor(l: Layer): AnimPropName[] {
  const base: AnimPropName[] = ['x', 'y', 'scale', 'rotation', 'opacity'];
  if (l.kind !== 'text') base.push('width', 'height');
  return base;
}

/** Bouton losange : ajoute/retire une image clé à l'instant courant. */
export function KeyToggle({ layer, name }: { layer: Layer; name: AnimPropName }) {
  const time = useStore((s) => s.time);
  const toggleKey = useStore((s) => s.toggleKey);
  const pr = layer.props[name];
  const animated = pr.keys.length > 0;
  const onKey = pr.keys.some((k) => k.t === time);
  return (
    <button
      className={`key-toggle ${animated ? 'animated' : ''} ${onKey ? 'on' : ''}`}
      data-tip={onKey ? 'Retirer l’image clé' : 'Ajouter une image clé ici'}
      onClick={() => toggleKey(layer.id, name)}
    >
      <Diamond filled={onKey} />
    </button>
  );
}

export function AnimRow({ layer, name }: { layer: Layer; name: AnimPropName }) {
  const time = useStore((s) => s.time);
  const setPropValue = useStore((s) => s.setPropValue);
  const ui = PROP_UI[name];
  const v = evalProp(layer.props[name], time);
  return (
    <Row
      label={
        <>
          <KeyToggle layer={layer} name={name} />
          {PROP_LABELS[name]}
        </>
      }
    >
      <ScrubNumber
        value={v}
        step={ui.step}
        min={ui.min}
        max={ui.max}
        suffix={ui.suffix}
        decimals={ui.decimals}
        onChange={(nv) => setPropValue(layer.id, name, nv, `prop:${layer.id}:${name}`)}
      />
    </Row>
  );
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

function TextProps({ layer }: { layer: TextLayer }) {
  const updateLayer = useStore((s) => s.updateLayer);
  const up = (p: Partial<TextLayer>, c?: string) => updateLayer(layer.id, p, c);
  return (
    <Section title="Texte">
      <TextInput multiline value={layer.text} onChange={(v) => up({ text: v }, `text:${layer.id}`)} />
      <Row label="Police">
        <select className="select" value={layer.fontFamily} onChange={(e) => up({ fontFamily: e.target.value })}>
          {FONTS.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </Row>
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
      <Row label="Couleur">
        <ColorInput value={layer.color} onChange={(v) => up({ color: v }, `color:${layer.id}`)} />
      </Row>
      <Row label="Majuscules">
        <input type="checkbox" className="check" checked={layer.uppercase} onChange={(e) => up({ uppercase: e.target.checked })} />
      </Row>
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
          <Section title="Transformation">
            {propsFor(layer)
              .filter((n) => n !== 'width' && n !== 'height')
              .map((n) => (
                <AnimRow key={n} layer={layer} name={n} />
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
          {layer.kind === 'text' && <TextProps layer={layer} />}
          {layer.kind !== 'text' && (
            <Section title={layer.kind === 'rect' ? 'Forme' : 'Image'}>
              <AnimRow layer={layer} name="width" />
              <AnimRow layer={layer} name="height" />
              {layer.kind === 'rect' && (
                <>
                  <Row label="Couleur">
                    <ColorInput value={layer.color} onChange={(v) => updateLayer(layer.id, { color: v }, `color:${layer.id}`)} />
                  </Row>
                  <Row label="Arrondi">
                    <ScrubNumber value={layer.radius} min={0} suffix="px" onChange={(v) => updateLayer(layer.id, { radius: Math.round(v) }, `rad:${layer.id}`)} />
                  </Row>
                </>
              )}
              {layer.kind === 'image' && (
                <Row label="Fichier">
                  <button className="btn small" onClick={() => window.dispatchEvent(new CustomEvent('incruste:replace-image', { detail: { layerId: layer.id } }))}>
                    {layer.src ? 'Remplacer…' : 'Choisir…'}
                  </button>
                </Row>
              )}
            </Section>
          )}
          <Section title="Effets">
            <AnimRow layer={layer} name="blur" />
            <p className="hint">Lueur, ombre portée et contour arrivent avec les univers Lumière et Ombre et relief.</p>
          </Section>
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
