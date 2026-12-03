import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { useSession } from '../auth/SessionContext';
import { PageDialog } from '../components/PageDialog';
import { SeatPicker } from '../components/SeatPicker';
import { paths, signInFor } from '../routes/paths';
import type { Concert, Seat, SeatMap } from '../types';
import { dateLabel, today } from '../utils/concerts';
import { newRequestId } from '../utils/requestId';

export function CheckoutPage() {
  const concerts = useOutletContext<Concert[]>();
  const { eventId } = useParams();
  const event = concerts.find((e) => e.id === eventId);
  return event && event.date >= today() ? (
    <OrderForm key={event.id} event={event} />
  ) : (
    <PageDialog title="Оформление недоступно">
      <Link to="/">Вернуться к афише</Link>
    </PageDialog>
  );
}
function OrderForm({ event }: { event: Concert }) {
  const { update, refresh } = useSession();
  const navigate = useNavigate();
  const [requestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hall, setHall] = useState<SeatMap | null>(null);
  const [hallError, setHallError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [seat, setSeat] = useState<Seat | null>(null);

  useEffect(() => {
    let current = true;
    api.seats(event.id).then(
      (map) => { if (current) setHall(map); },
      (err) => {
        if (!current) return;
        setHallError(errorText(err));
        if (err instanceof ApiError && err.status === 401) void refresh();
      },
    );
    return () => { current = false; };
  }, [event.id, attempt, refresh]);

  function reloadHall() {
    setHall(null);
    setHallError('');
    setSeat(null);
    setAttempt((count) => count + 1);
  }

  async function confirm() {
    if (busy || !seat) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.buy(event.id, requestId, seat);
      update(result);
      const ticket = result.tickets.find((t) => t.requestId === requestId && t.eventId === event.id);
      navigate(paths.profile, { replace: true, state: { issued: ticket?.number } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await refresh();
        navigate(signInFor(paths.checkout(event.id)), { replace: true });
      } else {
        setError(errorText(err));
        if (err instanceof ApiError && err.status === 409) reloadHall();
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageDialog title="Оформление билета">
      <h3>{event.title}</h3>
      <p className="af-muted">{[dateLabel(event), event.time].filter(Boolean).join(' · ')}</p>
      <p className="af-muted">
        {event.city} · {event.place}
      </p>
      <p>1 билет · Демонстрационное оформление без оплаты.</p>
      {hall && (
        <>
          <SeatPicker hall={hall} selected={seat} busy={busy} onSelect={(next) => {
            setSeat(next);
            setError('');
          }} />
          <p className="af-muted" role="status">
            {seat
              ? 'Ваше место · ряд ' + seat.row + ', место ' + seat.number
              : hall.occupied.length >= hall.rowCount * hall.seatsPerRow
                ? 'Свободных мест нет.'
                : 'Выберите свободное место на схеме.'}
          </p>
        </>
      )}
      {hallError ? (
        <>
          <p role="alert">{hallError}</p>
          <button className="af-text-button" onClick={reloadHall}>Повторить загрузку схемы</button>
        </>
      ) : !hall && (
        <p className="af-muted" role="status">Загружаем схему зала…</p>
      )}
      <div className="af-event-actions">
        <button className="af-ticket-link" onClick={confirm} disabled={busy || !seat}>
          {busy ? 'Оформляем…' : 'Подтвердить покупку'}
        </button>
        <Link to={paths.event(event.id)} className="af-text-button">
          К афише концерта
        </Link>
      </div>
      <p role="status" className="af-form-message">
        {error}
      </p>
    </PageDialog>
  );
}
