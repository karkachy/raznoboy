import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext, useParams } from 'react-router-dom';
import { paths } from '../routes/paths';
import type { Concert } from '../types';
import { dateLabel, today } from '../utils/concerts';
import { PageDialog } from '../components/PageDialog';
import { RatingPanel } from '../components/RatingPanel';
import { ReviewPanel } from '../components/ReviewPanel';
import { ConcertGallery, galleryArtworks } from '../components/ConcertGallery';
import { BookmarkButton } from '../components/BookmarkButton';

export function ConcertPage() {
  const events = useOutletContext<Concert[]>();
  const { eventId } = useParams();
  const { hash } = useLocation();
  const event = events.find((e) => e.id === eventId);
  useEffect(() => {
    if (hash === '#rating' || hash === '#reviews' || hash === '#bookmark') {
      const frame = requestAnimationFrame(() =>
        document.getElementById(hash.slice(1))?.scrollIntoView({ block: hash === '#reviews' ? 'start' : 'center' }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [eventId, hash]);
  if (!event)
    return (
      <PageDialog title="Концерт не найден">
        <Link to="/">Вернуться к афише</Link>
      </PageDialog>
    );
  return <ConcertDetails key={event.id} event={event} />;
}

function ConcertDetails({ event }: { event: Concert }) {
  const [index, setIndex] = useState(0);
  const artworks = galleryArtworks(event);
  const artwork = artworks[index];
  const [backdrop, setBackdrop] = useState(event.cover);

  useEffect(() => {
    if (artwork === backdrop) return;
    let current = true;
    const image = new Image();
    image.src = artwork;
    // Держим прежний цвет, пока следующая картинка не готова.
    void image.decode().then(() => {
      if (current) setBackdrop(artwork);
    }, () => {});
    return () => { current = false; };
  }, [artwork, backdrop]);

  const archive = event.date < today();
  return (
    <PageDialog
      title={event.title}
      className="af-concert-dialog"
      monochromeBackground
      backdrop={
        <div className="af-dialog-wash" aria-hidden="true">
          {[...new Set(artworks)].map((src) => (
            <img key={src} className="af-wash-image" src={src} alt="" data-active={src === backdrop} />
          ))}
        </div>
      }
    >
      <ConcertGallery event={event} index={index} artwork={artwork} onSelect={setIndex} />
      <p className="af-kicker">
        {event.kind}
        {archive ? ' · Архив' : ''}
      </p>
      <p className="af-muted">
        {[dateLabel(event), event.time, event.city, event.place].filter(Boolean).join(' · ')}
      </p>
      <p>{event.desc}</p>
      <RatingPanel eventId={event.id} />
      <div id="bookmark" className="af-event-actions">
        {archive ? (
          <a className="af-source-link" href={event.source} target="_blank" rel="noopener noreferrer">
            Страница события
          </a>
        ) : (
          <Link className="af-ticket-link" to={paths.checkout(event.id)}>
            Купить билет
          </Link>
        )}
        <BookmarkButton key={event.id} event={event} label={archive ? 'Сохранить' : 'Хочу пойти'} />
      </div>
      <ReviewPanel eventId={event.id} />
    </PageDialog>
  );
}
