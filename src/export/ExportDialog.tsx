import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../model/anim';
import { currentScene, useStore } from '../store';
import { ColorInput } from '../ui/widgets';
import { FORMATS, formatDef, rangeFrames, runExport, type ExportFormat, type ExportProgress, type ExportRange, type ExportResult } from './exporter';

const PREFS = 'incruste.export';

function loadPrefs(): { format: ExportFormat; range: ExportRange; scale: number; background: string; audio: boolean } {
  const d = { format: 'webm' as ExportFormat, range: 'all' as ExportRange, scale: 1, background: '#000000', audio: true };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(PREFS) || '{}') };
  } catch {
    return d;
  }
}

function size(bytes?: number) {
  if (!bytes) return '';
  if (bytes > 1e9) return `${(bytes / 1e9).toFixed(2)} Go`;
  if (bytes > 1e6) return `${(bytes / 1e6).toFixed(1)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1e3))} Ko`;
}

export function ExportDialog() {
  const open = useStore((s) => s.exportOpen);
  if (!open) return null;
  return <ExportPanel />;
}

function ExportPanel() {
  const scene = useStore((s) => currentScene(s));
  const time = useStore((s) => s.time);
  const close = () => useStore.getState().set({ exportOpen: false });
  const [prefs, setPrefs] = useState(loadPrefs);
  const [ffmpeg, setFfmpeg] = useState<{ ok: boolean; version?: string } | null>(null);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  const api = window.incruste?.exporter;
  const def = formatDef(prefs.format);
  const running = !!progress && !result;
  const hasAudio = scene.layers.some((l) => l.kind === 'audio' && l.visible && l.mediaPath);

  useEffect(() => {
    localStorage.setItem(PREFS, JSON.stringify(prefs));
  }, [prefs]);
  useEffect(() => {
    if (api) api.check().then(setFfmpeg);
    else setFfmpeg({ ok: false });
  }, [api]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !abort.current) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [start, end] = rangeFrames(scene, prefs.range);
  const w = Math.max(2, Math.round((scene.width * prefs.scale) / 2) * 2);
  const h = Math.max(2, Math.round((scene.height * prefs.scale) / 2) * 2);
  const blocked = def.ffmpeg && !ffmpeg?.ok ? (api ? 'FFmpeg est introuvable : installe-le ou réinstalle Incruste.' : "Les vidéos s'exportent depuis l'application de bureau.") : def.id === 'pngseq' && !api ? "La séquence PNG s'exporte depuis l'application de bureau." : null;
  const columns = useMemo(() => [['Images', 'Vidéos sur fond'], ['Vidéos transparentes']] as const, []);
  const set = (p: Partial<typeof prefs>) => setPrefs((x) => ({ ...x, ...p }));

  const go = async () => {
    setResult(null);
    abort.current = new AbortController();
    setProgress({ done: 0, total: def.still ? 1 : end - start, phase: 'render' });
    let r: ExportResult;
    try {
      r = await runExport({ scene, format: prefs.format, range: prefs.range, frame: time, scale: prefs.scale, background: prefs.background, audio: prefs.audio }, setProgress, abort.current.signal);
    } catch (e) {
      r = { ok: false, error: String((e as Error).message || e) };
    }
    abort.current = null;
    if (r.canceled) {
      setProgress(null);
      useStore.getState().set({ status: 'Export annulé' });
      return;
    }
    setResult(r);
    useStore.getState().set({ status: r.ok ? `Exporté : ${r.path}` : `Échec de l'export : ${r.error}` });
  };

  const pct = progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0;

  return (
    <div className="modal-back" onMouseDown={() => !running && close()}>
      <div className="modal export-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">
          Exporter « {scene.name} »<span className="grow" />
          <span className="export-meta">
            {scene.width}×{scene.height} · {scene.fps} i/s
          </span>
        </div>

        <div className="export-formats">
          {columns.map((col, ci) => (
            <div key={ci} className="export-col">
              {col.map((g) => (
                <div key={g} className="export-group">
                  <div className="modal-heading">{g}</div>
                  {FORMATS.filter((f) => f.group === g).map((f) => (
                    <button key={f.id} className={`export-format ${prefs.format === f.id ? 'on' : ''}`} disabled={running} onClick={() => set({ format: f.id })}>
                      <span className="export-format-name">
                        {f.label}
                        {f.alpha && <span className="tag">Alpha</span>}
                      </span>
                      <span className="export-format-detail">{f.detail}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="export-options">
          {def.still ? (
            <div className="export-opt">
              <span>Image</span>
              <span className="mono">
                tête de lecture · {formatTime(time, scene.fps)} (image {time})
              </span>
            </div>
          ) : (
            <div className="export-opt">
              <span>Plage</span>
              <div className="seg">
                {(
                  [
                    ['all', 'Synthé complet'],
                    ['in', 'Entrée'],
                    ['out', 'Sortie'],
                  ] as [ExportRange, string][]
                ).map(([v, l]) => (
                  <button key={v} className={prefs.range === v ? 'on' : ''} disabled={running} onClick={() => set({ range: v })}>
                    {l}
                  </button>
                ))}
              </div>
              <span className="mono muted">
                {end - start} images · {((end - start) / scene.fps).toFixed(2)} s
              </span>
            </div>
          )}
          <div className="export-opt">
            <span>Taille</span>
            <div className="seg">
              {[1, 0.5, 0.25].map((v) => (
                <button key={v} className={prefs.scale === v ? 'on' : ''} disabled={running} onClick={() => set({ scale: v })}>
                  {v * 100} %
                </button>
              ))}
            </div>
            <span className="mono muted">
              {w}×{h}
            </span>
          </div>
          {!def.alpha && (
            <div className="export-opt">
              <span>Fond</span>
              <ColorInput value={prefs.background} onChange={(v) => set({ background: v })} />
              <span className="muted">ce format n'a pas de transparence</span>
            </div>
          )}
          {def.audio && (
            <label className="export-opt export-check">
              <span>Son</span>
              <input type="checkbox" checked={prefs.audio && hasAudio} disabled={!hasAudio || running} onChange={(e) => set({ audio: e.target.checked })} />
              <span className="muted">{hasAudio ? 'inclure les calques son du synthé' : 'aucun calque son dans ce synthé'}</span>
            </label>
          )}
        </div>

        {blocked && <div className="font-warn">{blocked}</div>}

        {progress && (
          <div className="export-progress">
            <div className="export-bar">
              <div style={{ width: `${result ? 100 : pct}%` }} className={result && !result.ok ? 'err' : ''} />
            </div>
            <div className="export-progress-text">
              {result
                ? result.ok
                  ? `Terminé · ${size(result.bytes)}`
                  : `Échec : ${result.error}`
                : progress.phase === 'encode'
                  ? 'Finalisation du fichier…'
                  : def.still
                    ? 'Rendu de l’image…'
                    : `Rendu de l’image ${progress.done} / ${progress.total}`}
            </div>
            {result?.ok && result.path && <div className="export-path mono">{result.path}</div>}
          </div>
        )}

        <div className="modal-actions">
          {result?.ok && result.path && api && (
            <button className="btn" onClick={() => api.reveal(result.path!)}>
              Afficher dans le dossier
            </button>
          )}
          <span className="grow" />
          {running ? (
            <button className="btn" onClick={() => abort.current?.abort()}>
              Annuler l'export
            </button>
          ) : (
            <>
              <button className="btn" onClick={close}>
                Fermer
              </button>
              <button className="btn primary" disabled={!!blocked || (def.ffmpeg && !ffmpeg)} onClick={go}>
                {result ? 'Exporter à nouveau…' : 'Exporter…'}
              </button>
            </>
          )}
        </div>
        {def.ffmpeg && ffmpeg?.ok && <div className="export-foot muted">Encodage par FFmpeg {ffmpeg.version}</div>}
      </div>
    </div>
  );
}
