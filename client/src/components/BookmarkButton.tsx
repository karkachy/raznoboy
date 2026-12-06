import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { useSession } from '../auth/SessionContext';
import { paths, signInFor } from '../routes/paths';
import type { Concert } from '../types';

export function BookmarkButton({ event, label }: { event: Pick<Concert, 'id' | 'title'>; label?: string }) {
  const { session, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!session) return null;

  const saved = Boolean(session.savedConcerts?.some((concert) => concert.id === event.id));
  const description = 'Сохранить концерт «' + event.title + '»';
  const content = <><span className="af-bookmark-mark" aria-hidden="true" />{label && (saved ? 'Сохранено' : label)}</>;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      await api.setBookmark(event.id, !saved);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await refresh();
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!session.user) {
    return (
      <Link className="af-bookmark" to={signInFor(paths.event(event.id) + '#bookmark')}
        aria-label={description} title="Войти и сохранить концерт">
        {content}
      </Link>
    );
  }

  return (
    <span className="af-bookmark-control">
      <button type="button" className="af-bookmark" onClick={() => void toggle()} disabled={busy}
        aria-label={description} aria-pressed={saved} title={saved ? 'Убрать из сохранённых' : 'Сохранить концерт'}>
        {content}
      </button>
      {error && <small className="af-bookmark-error" role="alert">{error}</small>}
    </span>
  );
}
