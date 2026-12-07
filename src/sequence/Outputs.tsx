import { useEffect, useState } from 'react';
import type { OutputInfo } from '../App';
import { Icon } from '../ui/icons';

const BGS = [
  { id: 'black', label: 'Fond noir' },
  { id: 'green', label: 'Fond vert (incrustation)' },
  { id: 'transparent', label: 'Transparent' },
];

/** Barre des sorties : adresse OBS / vMix et fenêtre d'antenne sur un second écran. */
export function OutputsBar() {
  const out = window.incruste?.output;
  const [info, setInfo] = useState<OutputInfo | null>(null);
  const [clients, setClients] = useState(0);
  const [displayId, setDisplayId] = useState<number | null>(null);
  const [bg, setBg] = useState('black');
  const [screenOpen, setScreenOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!out) return;
    out.info().then((i) => {
      setInfo(i);
      setClients(i.clients);
      setScreenOpen(i.screenOpen);
      const other = i.displays.find((d) => !d.primary) ?? i.displays[0];
      setDisplayId(other?.id ?? null);
    });
    out.onClients(setClients);
    out.onScreenClosed(() => setScreenOpen(false));
  }, [out]);

  if (!out) {
    return <span className="muted small">Sorties OBS / vMix et second écran : disponibles dans l'application de bureau</span>;
  }
  if (!info) return null;
  if (info.error || !info.url) {
    return <span className="small out-error">Sortie OBS indisponible : {info.error ?? 'serveur non démarré'}</span>;
  }

  // La fenêtre d'antenne compte aussi comme un client connecté.
  const external = Math.max(0, clients - (screenOpen ? 1 : 0));

  return (
    <div className="outputs">
      <div className="out-chip" data-tip="Dans OBS : Source › Navigateur, 1920×1080. Dans vMix : Entrée › Web Browser.">
        <span className={`lamp ${external > 0 ? 'green' : ''}`} />
        <span className="out-label">OBS / vMix</span>
        <code>{info.url}</code>
        <button
          className="icon-btn"
          data-tip="Copier l'adresse"
          onClick={() => {
            navigator.clipboard.writeText(info.url!);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? '✓' : <Icon.copy />}
        </button>
        <span className="muted small">{external} connecté{external > 1 ? 's' : ''}</span>
      </div>
      <div className="out-chip">
        <span className={`lamp ${screenOpen ? 'red' : ''}`} />
        <span className="out-label">Second écran</span>
        <select className="select small" value={displayId ?? ''} onChange={(e) => setDisplayId(Number(e.target.value))}>
          {info.displays.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <select className="select small" value={bg} onChange={(e) => setBg(e.target.value)}>
          {BGS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <button
          className={`btn small ${screenOpen ? 'danger' : ''}`}
          onClick={async () => {
            if (screenOpen) {
              await out.openScreen(null);
              setScreenOpen(false);
            } else if (displayId != null) {
              setScreenOpen(await out.openScreen({ displayId, bg }));
            }
          }}
        >
          {screenOpen ? 'Fermer' : 'Ouvrir'}
        </button>
      </div>
    </div>
  );
}
