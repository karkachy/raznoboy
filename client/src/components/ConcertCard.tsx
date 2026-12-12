import { useState, type CSSProperties, type SyntheticEvent } from 'react';
import { Link, useMatch } from 'react-router-dom';
import { Poster } from './Poster';
import { BookmarkButton } from './BookmarkButton';
import { ConcertTitle } from './ConcertTitle';
import { paths } from '../routes/paths';
import type { Concert } from '../types';
import { calendarLabel, dateLabel } from '../utils/concerts';

export function ConcertCard({ event }: { event: Concert }) {
  const [cover, setCover] = useState<{ source: string; ratio: number } | null>(null);
  const dialogState = useMatch(paths.favorites) ? { from: paths.favorites } : undefined;
  const target = paths.event(event.id);
  const fullDate = dateLabel(event);
  const shortDate = event.dateLabel || calendarLabel(event.date, { day: 'numeric', month: 'short' }).replace(/\.$/, '');
  const edgeStyle = !event.coverPosition && cover?.source === event.cover
    ? ({
        '--cover-source': 'url(' + JSON.stringify(event.cover) + ')',
        '--cover-ratio': cover.ratio,
      } as CSSProperties)
    : undefined;

  function readRatio({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth, naturalHeight } = currentTarget;
    if (naturalWidth && naturalHeight) {
      setCover({ source: event.cover, ratio: naturalWidth / naturalHeight });
    }
  }

  return (
    <article className="af-card">
      <span className="af-card-wash" aria-hidden="true">
        <img className="af-wash-image" src={event.cover} alt="" decoding="async" loading="lazy" />
      </span>
      <Link className="af-poster" to={target} state={dialogState} aria-label={'Подробнее о ' + event.title} style={edgeStyle}>
        {edgeStyle && (
          <span className="af-poster-extension" aria-hidden="true">
            <span className="af-poster-reflection af-poster-reflection-x" />
            <span className="af-poster-reflection af-poster-reflection-y" />
          </span>
        )}
        <Poster event={event} lazy onLoad={event.coverPosition ? undefined : readRatio} />
      </Link>
      <div className="af-card-copy">
        <p className="af-kicker">{event.kind}</p>
        <div className="af-card-heading">
          <h3>
            <Link to={target} state={dialogState}>
              <ConcertTitle title={event.title} />
            </Link>
          </h3>
          <BookmarkButton event={event} />
        </div>
        <p className="af-muted af-card-meta">
          <time dateTime={event.date} title={fullDate}>
            <span className="af-full-date">{fullDate}</span>
            <span className="af-short-date">{shortDate}</span>
          </time>
          {event.time && ' · ' + event.time}
          <span className="af-card-location">
            <span className="af-location-separator"> · </span>
            {event.city}
            <span className="af-card-place">{event.place}</span>
          </span>
        </p>
      </div>
    </article>
  );
}
