import { useState } from 'react';
import { API_URL } from '../api';

export function Avatar({ name, image }: { name: string; image?: string }) {
  const [failedImage, setFailedImage] = useState<string>();
  return (
    <span className="af-avatar" aria-hidden="true">
      {image && image !== failedImage ? (
        <img src={API_URL + '/avatars/' + encodeURIComponent(image)} alt=""
          onError={() => setFailedImage(image)} />
      ) : Array.from(name)[0]?.toLocaleUpperCase('ru')}
    </span>
  );
}
