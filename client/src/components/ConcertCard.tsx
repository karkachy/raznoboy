import { useState, type CSSProperties, type SyntheticEvent } from 'react';
import { Link, useMatch } from 'react-router-dom';
import { Poster } from './Poster';
import { BookmarkButton } from './BookmarkButton';
import { paths } from '../routes/paths';
import type { Concert } from '../types';
import { dateLabel } from '../utils/concerts';

export function ConcertCard({ event }: { event: Concert }) {
  const [cover, setCover] = useState<{ source: string; ratio: number } | null>(null);
  const dialogState = useMatch(paths.favorites) ? { from: paths.favorites } : undefined;
  const target = paths.event(event.id);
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
          <h3><Link to={target} state={dialogState}>{event.title}</Link></h3>
          <BookmarkButton event={event} />
        </div>
        <p className="af-muted">{[dateLabel(event), event.time, event.city].filter(Boolean).join(' · ')}</p>
        <p className="af-muted">{event.place}</p>
      </div>
    </article>
  );
}
