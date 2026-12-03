import { useState } from 'react';
import type { ConcertMedia } from '../types';

export function YouTubeSlide({ video, preview }: { video: ConcertMedia['video']; preview: string }) {
  const [open, setOpen] = useState(false);
  const url = new URL('https://www.youtube.com/embed/' + (video.playlist ? 'videoseries' : video.id));
  if (video.playlist) url.searchParams.set('list', video.id);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('playsinline', '1');

  return (
    <div className="af-gallery-player">
      {open ? (
        <iframe
          src={url.href}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <>
          <img className="af-gallery-preview" src={preview} alt="" />
          <button
            type="button"
            className="af-gallery-play"
            aria-label="Воспроизвести видео"
            onClick={() => setOpen(true)}
          >
            <span aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
