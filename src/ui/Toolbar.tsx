import { useStore, type Tool } from '../store';
import { Icon } from './icons';

export const TOOLS: { id: Tool; label: string; key: string; icon: () => JSX.Element; soon?: boolean }[] = [
  { id: 'select', label: 'Sélection', key: 'V', icon: Icon.select },
  { id: 'text', label: 'Texte', key: 'T', icon: Icon.text },
  { id: 'rect', label: 'Rectangle', key: 'R', icon: Icon.rect },
  { id: 'ellipse', label: 'Ellipse', key: 'E', icon: Icon.ellipse },
  { id: 'image', label: 'Image, vidéo ou son', key: 'I', icon: Icon.image },
  { id: 'mask', label: 'Masque', key: 'M', icon: Icon.mask },
  { id: 'hand', label: 'Main', key: 'H', icon: Icon.hand },
  { id: 'zoom', label: 'Zoom', key: 'Z', icon: Icon.zoom },
];

export function Toolbar() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  return (
    <div className="toolbar">
      {TOOLS.map((t, i) => (
        <div key={t.id}>
          {(i === 1 || i === 6) && <div className="toolbar-sep" />}
          <button
            className={`tool ${tool === t.id ? 'active' : ''} ${t.soon ? 'soon' : ''}`}
            onClick={() => setTool(t.id)}
            data-tip={`${t.label}${t.soon ? ' (bientôt)' : ''}  ${t.key}`}
          >
            <t.icon />
          </button>
        </div>
      ))}
    </div>
  );
}
