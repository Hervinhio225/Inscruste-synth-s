import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Valeur numérique qu'on modifie en glissant horizontalement dessus, ou en cliquant pour la saisir. */
export function ScrubNumber({
  value,
  onChange,
  step = 1,
  min,
  max,
  suffix,
  decimals = 0,
  width,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  decimals?: number;
  width?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const drag = useRef<{ x: number; v: number; moved: boolean } | null>(null);

  const clamp = (v: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
  const shown = Number.isFinite(value) ? value.toFixed(decimals) : '—';

  if (editing) {
    return (
      <input
        className="scrub-input"
        style={{ width }}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = parseFloat(text.replace(',', '.'));
          if (Number.isFinite(v)) onChange(clamp(v));
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setEditing(false);
          e.stopPropagation();
        }}
      />
    );
  }
  return (
    <span
      className="scrub"
      style={{ width }}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, v: value, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (Math.abs(dx) > 2) d.moved = true;
        if (d.moved) {
          const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
          onChange(clamp(+(d.v + dx * step * mult).toFixed(Math.max(decimals, 2))));
        }
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) {
          setText(shown);
          setEditing(true);
        }
      }}
    >
      {shown}
      {suffix && <span className="scrub-suffix">{suffix}</span>}
    </span>
  );
}

export function TextInput({ value, onChange, placeholder, multiline }: { value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const common = {
    className: 'text-input',
    value: v,
    placeholder,
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };
  if (multiline)
    return (
      <textarea
        {...common}
        rows={2}
        onChange={(e) => {
          setV(e.target.value);
          onChange(e.target.value);
        }}
      />
    );
  return (
    <input
      {...common}
      onChange={(e) => {
        setV(e.target.value);
        onChange(e.target.value);
      }}
    />
  );
}

export function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="color-input">
      <span className="swatch" style={{ background: value }} />
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="mono">{value.toUpperCase()}</span>
    </label>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}>
        <svg width="9" height="9" viewBox="0 0 10 10" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
          <path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        <span>{title}</span>
        <span className="section-right" onClick={(e) => e.stopPropagation()}>
          {right}
        </span>
      </div>
      {open && <div className="section-body">{children}</div>}
    </div>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="prop-row">
      <span className="prop-label">{label}</span>
      <span className="prop-value">{children}</span>
    </div>
  );
}

export function Panel({ title, children, actions, className }: { title: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={`panel ${className ?? ''}`}>
      <div className="panel-head">
        <span className="panel-title">{title}</span>
        <span className="panel-actions">{actions}</span>
      </div>
      <div className="panel-body">{children}</div>
    </div>
  );
}

/** Poignée de redimensionnement entre deux zones. */
export function Splitter({ dir, onDrag }: { dir: 'x' | 'y'; onDrag: (delta: number) => void }) {
  const last = useRef<number | null>(null);
  return (
    <div
      className={`splitter splitter-${dir}`}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        last.current = dir === 'x' ? e.clientX : e.clientY;
      }}
      onPointerMove={(e) => {
        if (last.current == null) return;
        const cur = dir === 'x' ? e.clientX : e.clientY;
        onDrag(cur - last.current);
        last.current = cur;
      }}
      onPointerUp={() => (last.current = null)}
    />
  );
}
