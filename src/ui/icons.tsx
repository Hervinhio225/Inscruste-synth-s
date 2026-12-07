import type { ReactNode } from 'react';

function Svg({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export const Icon = {
  select: () => (
    <Svg>
      <path d="M5 3l13 8-6 1.5L9 19z" />
    </Svg>
  ),
  text: () => (
    <Svg>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </Svg>
  ),
  rect: () => (
    <Svg>
      <rect x="4" y="6" width="16" height="12" rx="1.5" />
    </Svg>
  ),
  ellipse: () => (
    <Svg>
      <ellipse cx="12" cy="12" rx="8.5" ry="6.5" />
    </Svg>
  ),
  video: () => (
    <Svg>
      <rect x="3" y="6" width="13" height="12" rx="1.5" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </Svg>
  ),
  audio: () => (
    <Svg>
      <path d="M4 10v4h4l5 4V6L8 10z" />
      <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
    </Svg>
  ),
  image: () => (
    <Svg>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M20 16l-5-5-8 8" />
    </Svg>
  ),
  mask: () => (
    <Svg>
      <circle cx="10" cy="12" r="6" />
      <path d="M14 6.6A6 6 0 1 1 14 17.4" strokeDasharray="2 2" />
    </Svg>
  ),
  hand: () => (
    <Svg>
      <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 6-6 6-2.6 0-4-1.2-5.4-3.2L3.8 13.6a1.5 1.5 0 0 1 2.4-1.8L8 14" />
    </Svg>
  ),
  zoom: () => (
    <Svg>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5M8 10.5h5M10.5 8v5" />
    </Svg>
  ),
  eye: () => (
    <Svg size={14}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </Svg>
  ),
  eyeOff: () => (
    <Svg size={14}>
      <path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.5 7.6A17 17 0 0 0 2 12s3.5 6 10 6a9.6 9.6 0 0 0 4-.9" />
    </Svg>
  ),
  lock: () => (
    <Svg size={14}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  ),
  unlock: () => (
    <Svg size={14}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </Svg>
  ),
  chevron: ({ open }: { open: boolean }) => (
    <svg width="10" height="10" viewBox="0 0 10 10" style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform .12s' }}>
      <path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  play: () => (
    <Svg size={16}>
      <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
    </Svg>
  ),
  pause: () => (
    <Svg size={16}>
      <path d="M7 5v14M17 5v14" strokeWidth={3} />
    </Svg>
  ),
  toStart: () => (
    <Svg size={16}>
      <path d="M6 5v14M19 5l-10 7 10 7z" fill="currentColor" />
    </Svg>
  ),
  toEnd: () => (
    <Svg size={16}>
      <path d="M18 5v14M5 5l10 7-10 7z" fill="currentColor" />
    </Svg>
  ),
  stepBack: () => (
    <Svg size={16}>
      <path d="M15 6l-6 6 6 6" />
    </Svg>
  ),
  stepFwd: () => (
    <Svg size={16}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  ),
  loop: () => (
    <Svg size={16}>
      <path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />
    </Svg>
  ),
  plus: () => (
    <Svg size={14}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  ),
  trash: () => (
    <Svg size={14}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </Svg>
  ),
  copy: () => (
    <Svg size={14}>
      <rect x="8" y="8" width="12" height="12" rx="1.5" />
      <path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" />
    </Svg>
  ),
  safe: () => (
    <Svg size={15}>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <rect x="6.5" y="8" width="11" height="8" strokeDasharray="2 1.6" />
    </Svg>
  ),
  grid: () => (
    <Svg size={15}>
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </Svg>
  ),
  fit: () => (
    <Svg size={15}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Svg>
  ),
  field: () => (
    <Svg size={14}>
      <rect x="3" y="7" width="18" height="10" rx="2" />
      <path d="M7 12h6" />
    </Svg>
  ),
  live: () => (
    <Svg size={16}>
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14" />
    </Svg>
  ),
  stop: () => (
    <Svg size={16}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />
    </Svg>
  ),
  cue: () => (
    <Svg size={16}>
      <path d="M4 12h12M12 6l6 6-6 6" />
    </Svg>
  ),
};

export function Diamond({ filled, size = 10 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10">
      <path d="M5 0.8L9.2 5 5 9.2 0.8 5z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
