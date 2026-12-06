import type { ReactEventHandler } from 'react';
import type { Concert } from '../types';

export function Poster({
  event,
  className = '',
  lazy = false,
  onLoad,
}: {
  event: Concert;
  className?: string;
  lazy?: boolean;
  onLoad?: ReactEventHandler<HTMLImageElement>;
}) {
  return (
    <img
      src={event.cover}
      alt=""
      decoding="async"
      loading={lazy ? 'lazy' : 'eager'}
      onLoad={onLoad}
      className={className + (event.coverPosition ? ' af-photo' : '')}
      style={event.coverPosition ? { objectPosition: event.coverPosition } : undefined}
    />
  );
}
