import { useRef } from 'react';
import type { Concert } from '../types';
import { YouTubeSlide } from './YouTubeSlide';

export function galleryArtworks(event: Concert) {
  const { video, photos = [] } = event.media ?? {};
  return [event.cover, ...(video ? [photos[0]?.src ?? event.cover] : []), ...photos.map((photo) => photo.src)];
}

export function ConcertGallery({
  event, index, artwork, onSelect,
}: {
  event: Concert;
  index: number;
  artwork: string;
  onSelect: (index: number) => void;
}) {
  const { video, photos = [] } = event.media ?? {};
  const tabs = ['Афиша', ...(video ? ['Видео'] : []), ...photos.map((_, index) => 'Фото ' + (index + 1))];
  const touch = useRef<{ x: number; y: number } | null>(null);
  const photo = photos[index - (video ? 2 : 1)];
  const clip = index === 1 ? video : undefined;

  function show(next: number) {
    const target = (next + tabs.length) % tabs.length;
    if (target === index) return;
    onSelect(target);
  }

  return (
    <figure className="af-gallery" aria-label="Афиша, видео и фотографии">
      <div
        className="af-gallery-stage"
        key={index}
        onTouchStart={(event) => {
          const finger = event.touches[0];
          touch.current = { x: finger.clientX, y: finger.clientY };
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const finger = event.changedTouches[0];
          const dx = finger.clientX - start.x;
          const dy = finger.clientY - start.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
        }}
        onTouchCancel={() => { touch.current = null; }}
      >
        {clip ? (
          <YouTubeSlide video={clip} preview={artwork} />
        ) : (
          <img src={artwork} alt={photo ? photo.credit : 'Афиша «' + event.title + '»'} />
        )}
      </div>

      {tabs.length > 1 && (
        <div className="af-gallery-controls" role="group" aria-label="Слайды" onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            show(index + (event.key === 'ArrowLeft' ? -1 : 1));
          }
        }}>
          <button className="af-icon" aria-label="Предыдущий слайд" onClick={() => show(index - 1)}>‹</button>
          <div className="af-gallery-marks">
            {tabs.map((label, position) => (
              <button key={label} aria-label={label} aria-pressed={index === position} onClick={() => show(position)}>
                <span aria-hidden="true">*</span>
              </button>
            ))}
          </div>
          <button className="af-icon" aria-label="Следующий слайд" onClick={() => show(index + 1)}>›</button>
        </div>
      )}
    </figure>
  );
}
