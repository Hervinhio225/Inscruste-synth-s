import type { ReactNode } from 'react';
import { useLogic } from './engine';
import { REACTION_EMOJI } from './simulator';

export type FrameKind = 'none' | 'facebook' | 'instagram' | 'youtube';

export const FRAME_OPTIONS: [FrameKind, string][] = [
  ['none', 'Sans cadre'],
  ['facebook', 'Direct type Facebook'],
  ['instagram', 'Vertical 9:16 type Instagram'],
  ['youtube', 'Direct type YouTube'],
];

/** Zone recouverte par l'interface de la plateforme : à éviter pour les synthés. */
function Hidden({ className, label }: { className: string; label?: string }) {
  return <div className={`sf-hidden ${className}`}>{label && <span>{label}</span>}</div>;
}

function Comments({ max, light }: { max: number; light?: boolean }) {
  const feed = useLogic((s) => s.feed);
  return (
    <div className={`sf-comments ${light ? 'light' : ''}`}>
      {feed.slice(-max).map((c) => (
        <div key={c.id} className="sf-comment">
          <span className="avatar" style={{ background: c.color }}>
            {c.initials}
          </span>
          <span>
            <b>{c.author}</b> {c.text.length > 90 ? `${c.text.slice(0, 89)}…` : c.text}
          </span>
        </div>
      ))}
    </div>
  );
}

function viewers(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} k` : String(n);
}

/**
 * Aperçu en situation : le moniteur dans un cadre générique de direct (dessiné pour Incruste,
 * sans logos), avec les zones que les boutons des applications recouvrent.
 */
export function SocialFrame({ kind, children }: { kind: FrameKind; children: ReactNode }) {
  const reactions = useLogic((s) => s.reactions);
  const feedLen = useLogic((s) => s.feed.length);
  if (kind === 'none') return <>{children}</>;
  const watching = viewers(240 + feedLen * 17);
  const topReactions = Object.entries(reactions)
    .filter(([k]) => k !== 'all')
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  if (kind === 'instagram')
    return (
      <div className="sf sf-vertical">
        <div className="sf-phone">
          <div className="sf-phone-screen">{children}</div>
          <Hidden className="ig-top" />
          <div className="sf-ui ig-head">
            <span className="avatar sf-me">IN</span>
            <b>ma_chaine</b>
            <span className="sf-live pink">EN DIRECT</span>
            <span className="sf-viewers">👁 {watching}</span>
            <span className="sf-close">✕</span>
          </div>
          <Hidden className="ig-bottom" />
          <div className="sf-ui ig-foot">
            <Comments max={4} light />
            <div className="sf-input">Ajouter un commentaire…</div>
          </div>
        </div>
      </div>
    );

  if (kind === 'youtube')
    return (
      <div className="sf sf-wide">
        {children}
        <Hidden className="yt-top" label="Titre et chaîne" />
        <div className="sf-ui yt-head">
          <span className="avatar sf-me">IN</span>
          <span className="sf-title">Émission en direct · Incruste</span>
        </div>
        <Hidden className="yt-bottom" label="Commandes du lecteur" />
        <div className="sf-ui yt-foot">
          <div className="yt-progress" />
          <div className="yt-controls">
            <span>▶</span>
            <span>🔊</span>
            <span className="sf-live red">● EN DIRECT</span>
            <span className="grow" />
            <span>⚙</span>
            <span>⛶</span>
          </div>
        </div>
      </div>
    );

  return (
    <div className="sf sf-wide">
      {children}
      <Hidden className="fb-top" />
      <div className="sf-ui fb-head">
        <span className="sf-live red">EN DIRECT</span>
        <span className="sf-viewers">👁 {watching}</span>
      </div>
      <Hidden className="fb-bottom" label="Commentaires et réactions" />
      <div className="sf-ui fb-foot">
        <Comments max={3} light />
        <div className="fb-reactions">
          {topReactions.map(([k, n]) => (
            <span key={k}>
              {REACTION_EMOJI[k] ?? '👍'} {n}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
