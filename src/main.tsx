import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/inter/900.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

/** Infobulle unique pour tous les éléments qui portent `data-tip`. */
function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
      clearTimeout(timer);
      if (!el) return setTip(null);
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        setTip({ text: el.dataset.tip!, x: r.left + r.width / 2, y: r.bottom + 6 });
      }, 350);
    };
    const hide = () => {
      clearTimeout(timer);
      setTip(null);
    };
    window.addEventListener('mouseover', over);
    window.addEventListener('pointerdown', hide);
    return () => {
      window.removeEventListener('mouseover', over);
      window.removeEventListener('pointerdown', hide);
    };
  }, []);
  if (!tip) return null;
  const [label, key] = tip.text.split('  ');
  return (
    <div className="tooltip" style={{ left: Math.min(window.innerWidth - 120, Math.max(8, tip.x)), top: tip.y }}>
      {label}
      {key && <kbd>{key}</kbd>}
    </div>
  );
}

const weights = ['400', '500', '600', '700', '800', '900'];
Promise.all(weights.map((w) => document.fonts.load(`${w} 32px Inter`)))
  .catch(() => undefined)
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <>
        <App />
        <Tooltip />
      </>,
    );
  });
