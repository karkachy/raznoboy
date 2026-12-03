import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { paths } from '../routes/paths';
import type { Concert } from '../types';
import { dateLabel, formatRating, ratingColor } from '../utils/concerts';
import { CoverFrame } from './CoverFrame';
import { Poster } from './Poster';

export function Featured({ events, all, today }: { events: Concert[]; all: Concert[]; today: string }) {
  const [selection, setSelection] = useState({ position: 0, requested: 0, previous: null as Concert | null });
  const { session } = useSession();
  const index = selection.position % events.length;
  const current = events[index];
  const incoming = events[selection.requested % events.length];
  // Длинные подписи резервируют высоту блока при смене слайда.
  const captionSamples = useMemo(() => all.length <= 24
    ? all
    : [...all].sort((a, b) => b.title.length - a.title.length).slice(0, 12), [all]);

  useEffect(() => {
    if (!current || !incoming || current.id === incoming.id) return;
    let active = true;
    const image = new Image();
    image.src = incoming.cover;
    const requested = selection.requested;
    // Меняем подпись и ссылку, когда обложку уже можно показать.
    void image.decode().catch(() => {}).then(() => {
      if (!active) return;
      setSelection((slide) => slide.requested === requested
        ? { position: requested, requested, previous: current }
        : slide);
    });
    return () => { active = false; };
  }, [current, incoming, selection.requested]);

  if (!events.length) return null;
  const following = [...events.slice(index + 1), ...events.slice(0, index)];
  const other = following.filter((event) => event.genre !== current.genre);
  const first = other[0] || following[0];
  const second =
    other.find((event) => event.genre !== first?.genre) || following.find((event) => event !== first);
  const previous = selection.previous;
  const captions = new Set([...captionSamples, current, ...(previous ? [previous] : [])]);
  function select(requested: number) {
    setSelection((slide) => ({ ...slide, requested }));
  }
  return (
    <section id="af-hits">
      <div className="af-head af-feature-head">
        <h1>На слуху</h1>
        <div className="af-actions">
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              className="af-icon"
              disabled={events.length < 2}
              aria-label={direction < 0 ? 'Предыдущее событие' : 'Следующее событие'}
              onClick={() => setSelection((slide) => ({
                ...slide,
                requested: (slide.requested + events.length + direction) % events.length,
              }))}
            >
              {direction < 0 ? '‹' : '›'}
            </button>
          ))}
        </div>
      </div>
      <article
        id="af-feature"
        aria-live="polite"
        aria-busy={incoming.id !== current.id}
        data-transition={Boolean(previous)}
      >
        <div id="af-spot-captions">
          {Array.from(captions, (event) => {
            const rating = session?.ratings.find((r) => r.eventId === event.id);
            return (
              <div
                className="af-spot-copy"
                key={event.id}
                inert={event.id !== current.id}
                aria-hidden={event.id !== current.id}
                data-leaving={event.id === previous?.id}
              >
                <div className="af-spot-info">
                  <p className="af-kicker">
                    {event.kind}
                    {event.date < today ? ' · Архив' : ''}
                  </p>
                  <div className="af-rated-heading">
                    <h2 className="af-event-title">
                      <span>{event.title}</span>
                    </h2>
                    {rating && (
                      <Link
                        className="af-rating-badge"
                        style={{ '--rating-color': ratingColor(rating.average) } as CSSProperties}
                        to={paths.event(event.id) + '#rating'}
                        aria-label={'Оценка зрителей ' + formatRating(rating.average) + ' из 5'}
                      >
                        <span className="af-rating-badge-halo" aria-hidden="true" />
                        {formatRating(rating.average)}
                      </Link>
                    )}
                  </div>
                  <p className="af-spot-date">{[dateLabel(event), event.time].filter(Boolean).join(' · ')}</p>
                  <p className="af-muted">
                    {event.city} · {event.place}
                  </p>
                </div>
                <Link className="af-cta" to={paths.event(event.id)}>
                  Подробнее
                </Link>
              </div>
            );
          })}
        </div>
        <div id="af-spot-cover">
          {previous && (
            <div key={'previous-' + previous.id} className="af-spot-art af-spot-previous" aria-hidden="true">
              <CoverFrame src={previous.cover}><Poster event={previous} /></CoverFrame>
            </div>
          )}
          <Link
            key={current.id}
            className="af-spot-art"
            to={paths.event(current.id)}
            aria-label={'Подробнее о ' + current.title}
          >
            <CoverFrame src={current.cover}><Poster event={current} /></CoverFrame>
          </Link>
        </div>
      </article>
      {first && (
        <div className="af-picks">
          {[first, second]
            .filter((e): e is Concert => Boolean(e))
            .map((event) => (
              <button key={event.id} className="af-pick" onClick={() => select(events.indexOf(event))}>
                <Poster event={event} />
                <span className="af-pick-label">
                  <strong>{event.title}</strong>
                  <small>
                    {dateLabel(event)} · {event.city}
                  </small>
                </span>
              </button>
            ))}
        </div>
      )}
    </section>
  );
}
