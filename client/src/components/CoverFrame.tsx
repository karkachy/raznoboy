import type { CSSProperties, ReactNode } from 'react';

export function CoverFrame({ src, children }: { src: string; children: ReactNode }) {
  return (
    <span
      className="af-cover-frame"
      style={{ '--frame-cover': 'url(' + JSON.stringify(src) + ')' } as CSSProperties}
    >
      {children}
    </span>
  );
}
