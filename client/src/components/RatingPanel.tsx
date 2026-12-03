import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { paths, signInFor } from '../routes/paths';
import { api, ApiError, errorText } from '../api';
import { useSession } from '../auth/SessionContext';
import { formatRating } from '../utils/concerts';
import { StarPicker, Stars } from './Stars';

export function RatingPanel({ eventId }: { eventId: string }) {
  const { session, update, refresh } = useSession();
  const navigate = useNavigate();
  const rating = session?.ratings.find((r) => r.eventId === eventId);
  const [choice, setChoice] = useState<number | null>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selected = choice === undefined ? rating?.mine : choice;
  const login = signInFor(paths.event(eventId) + '#rating');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    try {
      update(await api.rate(eventId, selected));
      setChoice(undefined);
      setMessage('Ваша оценка сохранена.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await refresh();
        navigate(login, { replace: true });
      } else setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      update(await api.unrate(eventId));
      setChoice(undefined);
      setMessage('Оценка удалена.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await refresh();
        navigate(login, { replace: true });
      } else setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="rating">
      {rating && (
        <div className="af-rating">
          <span className="af-rating-label">Оценка зрителей · голосов: {rating.count}</span>
          <Stars score={rating.average} />
          <b>{formatRating(rating.average)} / 5</b>
        </div>
      )}
      {session?.user ? (
        <form className="af-vote" onSubmit={submit}>
          <StarPicker name="score" score={selected} disabled={busy} onSelect={(score) => {
            setChoice(score);
            setMessage('');
          }} />
          <div className="af-event-actions">
            <button className="af-text-button" disabled={busy || !selected || selected === rating?.mine}>
              {busy ? 'Сохраняем…' : rating?.mine ? 'Изменить оценку' : 'Сохранить оценку'}
            </button>
            {rating?.mine && (
              <button type="button" className="af-text-button" disabled={busy} onClick={remove}>
                Удалить оценку
              </button>
            )}
          </div>
          <p className="af-form-message" role="status">
            {message}
          </p>
        </form>
      ) : (
        <Link className="af-text-button" to={login}>
          Войти и оценить
        </Link>
      )}
    </section>
  );
}
