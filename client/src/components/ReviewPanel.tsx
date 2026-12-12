import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { useSession } from '../auth/SessionContext';
import { paths, signInFor } from '../routes/paths';
import type { Review } from '../types';
import { StarPicker, Stars } from './Stars';
import { Avatar } from './Avatar';

const maxLength = 1000;
const reviewDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'long',
  timeZone: 'Asia/Novosibirsk',
});

export function ReviewPanel({ eventId }: { eventId: string }) {
  const { session, refresh } = useSession();
  const navigate = useNavigate();
  const login = signInFor(paths.event(eventId) + '#reviews');
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [action, setAction] = useState<'edit' | 'delete' | null>(null);
  const [draft, setDraft] = useState('');
  const [choice, setChoice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const mine = reviews?.find((review) => review.mine);
  const ownScore = session?.ratings.find((rating) => rating.eventId === eventId)?.mine ?? null;

  useEffect(() => {
    let current = true;
    api.reviews(eventId).then(
      (items) => { if (current) setReviews(items); },
      (err) => { if (current) setLoadError(errorText(err)); },
    );
    return () => { current = false; };
  }, [eventId, attempt]);

  function startEditing() {
    setDraft(mine?.body ?? '');
    setChoice(ownScore);
    setMessage('');
    setAction('edit');
  }

  async function changeReview(review: { body: string; score: number } | null) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const items = review
        ? await api.saveReview(eventId, review.body, review.score)
        : await api.deleteReview(eventId);
      if (review && review.score !== ownScore) await refresh();
      setReviews(items);
      setAction(null);
      setMessage(review ? 'Отзыв опубликован.' : 'Отзыв удалён.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await refresh();
        navigate(login, { replace: true });
      } else {
        setMessage(errorText(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="reviews" className="af-reviews" aria-labelledby="af-reviews-title">
      <h3 id="af-reviews-title">Отзывы</h3>
      {loadError ? (
        <>
          <p role="alert">{loadError}</p>
          <button className="af-text-button" onClick={() => {
            setLoadError('');
            setAttempt((count) => count + 1);
          }}>
            Повторить загрузку
          </button>
        </>
      ) : reviews === null ? (
        <p role="status" className="af-muted">Загружаем отзывы…</p>
      ) : (
        <>
          {!reviews.length && <p className="af-muted">Пока отзывов нет.</p>}
          {session && !session.user && (
            <Link className="af-text-button" to={login}>Войти и написать отзыв</Link>
          )}
          {session?.user && action === null && (
            <div className="af-review-actions">
              <button className="af-text-button" onClick={startEditing}>
                {mine ? 'Редактировать отзыв' : 'Написать отзыв'}
              </button>
              {mine && <button className="af-text-button" onClick={() => {
                setMessage('');
                setAction('delete');
              }}>Удалить отзыв</button>}
            </div>
          )}
          {action === 'edit' && (
            <form className="af-review-form" onSubmit={(event) => {
              event.preventDefault();
              const body = draft.trim();
              if (!body) return setMessage('Введите текст отзыва.');
              if (choice === null) return setMessage('Выберите оценку от 1 до 5.');
              void changeReview({ body, score: choice });
            }}>
              <label htmlFor="af-review-text">Ваш отзыв</label>
              <textarea
                id="af-review-text"
                rows={4}
                maxLength={maxLength}
                value={draft}
                aria-describedby="af-review-limit"
                onChange={(event) => {
                  setDraft(event.target.value);
                  setMessage('');
                }}
                disabled={busy}
                autoFocus
              />
              <small id="af-review-limit" className="af-muted">{draft.length} / {maxLength}</small>
              <StarPicker name="review-score" score={choice} disabled={busy} onSelect={(score) => {
                setChoice(score);
                setMessage('');
              }} />
              <div className="af-review-actions">
                <button className="af-ticket-link" disabled={busy}>
                  {busy ? 'Сохраняем…' : mine ? 'Сохранить отзыв' : 'Опубликовать отзыв'}
                </button>
                <button type="button" className="af-text-button" disabled={busy} onClick={() => {
                  setAction(null);
                  setMessage('');
                }}>Отмена</button>
              </div>
            </form>
          )}
          {action === 'delete' && (
            <div className="af-review-actions">
              <p>Удалить ваш отзыв?</p>
              <button className="af-text-button" disabled={busy} onClick={() => void changeReview(null)}>
                Да, удалить
              </button>
              <button className="af-text-button" disabled={busy} onClick={() => {
                setAction(null);
                setMessage('');
              }}>Отмена</button>
            </div>
          )}
          <p className="af-form-message" role="status">{message}</p>
          {reviews.length > 0 && (
            <ul className="af-review-list">
              {reviews.map((review) => {
                const score = review.mine && session?.user ? ownScore : review.score;
                return (
                  <li key={review.id}>
                    <div className="af-review-meta">
                      <Avatar name={review.author} image={review.avatar} />
                      <strong>{review.author}</strong>
                      {score !== null && <Stars score={score} label={'Оценка ' + score + ' из 5'} />}
                      <time dateTime={new Date(review.updatedAt).toISOString()}>
                        {reviewDate.format(review.updatedAt)}
                      </time>
                    </div>
                    <p>{review.body}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
