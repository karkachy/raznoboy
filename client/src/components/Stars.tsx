import { useEffect, useRef, type CSSProperties } from 'react';
import { ratingColor } from '../utils/concerts';

const scores = [1, 2, 3, 4, 5];

export function Stars({ score, label }: { score: number; label?: string }) {
  return (
    <span
      className="af-stars"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={!label}
      style={{ '--rating-color': ratingColor(score) } as CSSProperties}
    >
      {scores.map((star) => {
        const fill = Math.round(Math.min(1, Math.max(0, score - star + 1)) * 100);
        return <span className="af-rating-star" key={star} style={{ '--fill': fill + '%' } as CSSProperties} />;
      })}
    </span>
  );
}

export function StarPicker({
  name,
  score,
  disabled,
  onSelect,
}: {
  name: string;
  score: number | null | undefined;
  disabled: boolean;
  onSelect: (score: number | null) => void;
}) {
  const stars = useRef<HTMLDivElement>(null);
  const flights = useRef(new Set<Animation>());

  useEffect(() => {
    const activeFlights = flights.current;
    return () => activeFlights.forEach((flight) => flight.cancel());
  }, []);

  function select(next: number | null) {
    const previous = score ?? 0;
    const revealed = next ?? 0;
    if (revealed < previous) flights.current.forEach((flight) => flight.cancel());
    if (revealed > previous && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const layer = document.getElementById('dialog-root');
      const foils = stars.current?.querySelectorAll<HTMLSpanElement>('.af-star-foil');
      if (layer && foils) {
        Array.from(foils).slice(previous, revealed).forEach((foil, index) => {
          if (!foil.animate) return;
          const { left, top, width, height } = foil.getBoundingClientRect();
          const star = foil.cloneNode(true) as HTMLSpanElement;
          star.classList.add('af-star-flight');
          Object.assign(star.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
          layer.append(star);

          const direction = (previous + index) % 2 ? 1 : -1;
          const fall = window.innerHeight - top + height + 20;
          const delay = 55 * index;
          const flight = star.animate([
            {
              transform: 'translate(0, 0) rotate(0deg)',
              filter: 'brightness(1) saturate(1) hue-rotate(0deg)',
              easing: 'cubic-bezier(.16,.8,.32,1)',
            },
            {
              offset: .25,
              transform: `translate(${direction * 9}px, -37px) rotate(${direction * 22}deg) scale(1.13)`,
              filter: 'brightness(1.22) saturate(1.3) hue-rotate(-22deg)',
              easing: 'cubic-bezier(.56,.05,.9,.54)',
            },
            {
              transform: `translate(${direction * 44}px, ${fall}px) rotate(${direction * 128}deg) scale(.88)`,
              filter: 'brightness(.9) saturate(1.15) hue-rotate(18deg)',
            },
          ], { duration: 660, delay, fill: 'both' });
          const glow = foil.parentElement?.querySelector('.af-star-base')?.animate([
            { opacity: 0 },
            {
              offset: .35,
              opacity: 1,
              filter: 'drop-shadow(0 0 6px currentColor) drop-shadow(0 0 12px currentColor)',
            },
            { opacity: 1 },
          ], { duration: 420, delay: delay + 32, fill: 'backwards', easing: 'ease-out' });
          flights.current.add(flight);
          void flight.finished.catch(() => {}).finally(() => {
            glow?.cancel();
            star.remove();
            flights.current.delete(flight);
          });
        });
      }
    }
    onSelect(next);
  }

  return (
    <fieldset className="af-star-picker" disabled={disabled}>
      <legend>Ваша оценка</legend>
      <div className="af-vote-stars" ref={stars} style={{ '--rating-color': ratingColor(score ?? 5) } as CSSProperties}>
        {scores.map((star) => (
          <label
            key={star}
            className={star <= (score ?? 0) ? 'af-filled' : ''}
          >
            <input
              type="radio"
              name={name}
              value={star}
              checked={score === star}
              aria-label={star + ' из 5'}
              onClick={() => {
                if (star === 1 && score === 1) select(null);
              }}
              onChange={() => select(star)}
            />
            <span className="af-star-base" aria-hidden="true">
              <span className="af-star-score-halo" />
              <span className="af-star-face" />
            </span>
            <span
              className="af-star-foil"
              style={{ backgroundPosition: `${(star - 1) * 25}% ${(star * 23) % 100}%` }}
              aria-hidden="true"
            >
              <span className="af-star-foil-halo" />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
