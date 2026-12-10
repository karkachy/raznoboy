import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { api, ApiError, errorText } from '../api';
import { paths } from '../routes/paths';
import { PageDialog } from '../components/PageDialog';
import { BookmarkButton } from '../components/BookmarkButton';
import { SupportPanel } from '../components/SupportPanel';
import { dateLabel, today } from '../utils/concerts';
import type { Ticket } from '../types';

const ticketNumber = (n: number) => 'RZ-' + String(n).padStart(6, '0');
export function ProfilePage() {
  const { session, update, refresh } = useSession();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [supportOpen, setSupportOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function logout() {
    setBusy(true);
    try {
      update(await api.logout());
      navigate(paths.home, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  if (!session?.user) return null;
  const issued = !notice && session.tickets.some((t) => t.number === state?.issued);
  const saved = session.savedConcerts ?? [];
  return (
    <PageDialog title="Профиль">
      <NameEditor key={session.user.name} name={session.user.name} />
      {session.user.role === 'admin' && (
        <Link className="af-staff-profile-link" to={paths.admin}>Кабинет администратора</Link>
      )}
      {session.user.role === 'artist' && (
        <Link className="af-staff-profile-link" to={paths.artist}>Мои концерты</Link>
      )}
      {issued && <p className="af-ticket-issued" role="status">Билет № {ticketNumber(state.issued)} оформлен.</p>}
      <p role="status" className="af-form-message">
        {notice}
      </p>
      <section className="af-profile-tickets">
        <h3>Мои билеты</h3>
        {session.tickets.length ? (
          <ul>
            {session.tickets.map((ticket) => (
              <TicketRow
                key={ticket.number}
                ticket={ticket}
                onReturned={() => setNotice('Билет № ' + ticketNumber(ticket.number) + ' возвращён.')}
              />
            ))}
          </ul>
        ) : (
          <p className="af-muted">Здесь появятся билеты после покупки.</p>
        )}
      </section>
      <section className="af-profile-saved" aria-labelledby="af-saved-title">
        <h3 id="af-saved-title">Сохранённые концерты</h3>
        {saved.length ? (
          <ul>
            {saved.map((event) => (
              <li key={event.id} className="af-card-heading">
                <div>
                  <Link to={paths.event(event.id)}>{event.title}</Link>
                  <p className="af-muted">{[dateLabel(event), event.city, event.place].filter(Boolean).join(' · ')}</p>
                </div>
                <BookmarkButton event={event} />
              </li>
            ))}
          </ul>
        ) : <p className="af-muted">Здесь появятся концерты, которые ты сохранишь.</p>}
      </section>
      <details onToggle={(event) => setSupportOpen(event.currentTarget.open)}>
        <summary>Мои обращения в поддержку</summary>
        {supportOpen && <SupportPanel />}
      </details>
      {session.user.role === 'support' && (
        <details onToggle={(event) => setQueueOpen(event.currentTarget.open)}>
          <summary>Очередь техподдержки</summary>
          {queueOpen && <SupportPanel queue />}
        </details>
      )}
      <button className="af-text-button" onClick={logout} disabled={busy}>
        Выйти
      </button>
      <p role="alert">{error}</p>
    </PageDialog>
  );
}

// Редактирование имени: проверка на клиенте, затем PATCH /api/account.
function NameEditor({ name }: { name: string }) {
  const { update, refresh } = useSession();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const trimmed = value.trim();
    if (!trimmed) return setError('Введите имя.');
    if (trimmed.length > 30) return setError('Имя не длиннее 30 символов.');
    if (trimmed === name) return setEditing(false);
    setBusy(true);
    setError('');
    try {
      update(await api.rename(trimmed));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await refresh();
      else setError(errorText(err));
      setBusy(false);
    }
  }
  if (!editing)
    return (
      <div className="af-profile-name">
        <p>{name}</p>
        <button className="af-text-button" onClick={() => setEditing(true)}>
          Изменить имя
        </button>
      </div>
    );
  return (
    <form className="af-profile-form" onSubmit={save} noValidate>
      <label>
        Имя
        <input
          name="name"
          value={value}
          maxLength={30}
          autoComplete="given-name"
          autoFocus
          aria-invalid={Boolean(error)}
          aria-describedby="af-name-error"
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
        />
      </label>
      <p id="af-name-error" className="af-form-message" role="alert">
        {error}
      </p>
      <div className="af-event-actions">
        <button className="af-ticket-link" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button
          type="button"
          className="af-text-button"
          disabled={busy}
          onClick={() => {
            setValue(name);
            setError('');
            setEditing(false);
          }}
        >
          Отмена
        </button>
      </div>
    </form>
  );
}

// Возврат билета с подтверждением: DELETE /api/tickets/:number.
function TicketRow({ ticket, onReturned }: { ticket: Ticket; onReturned: () => void }) {
  const { update, refresh } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const returnButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const refundable = ticket.date >= today();
  useLayoutEffect(() => {
    if (confirming) {
      cancelButton.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      returnButton.current?.focus();
    }
  }, [confirming]);
  async function confirmReturn() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await api.returnTicket(ticket.number);
      onReturned();
      update(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await refresh();
      else setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <li className="af-profile-ticket">
      <small className="af-kicker">Билет № {ticketNumber(ticket.number)}</small>
      <h4>{ticket.title}</h4>
      <p className="af-muted">{[dateLabel(ticket), ticket.time].filter(Boolean).join(' · ')}</p>
      <p className="af-muted">
        {ticket.city} · {ticket.place}
      </p>
      {ticket.seat && <p className="af-ticket-seat">Ряд {ticket.seat.row}, место {ticket.seat.number}</p>}
      {refundable &&
        (confirming ? (
          <div className="af-event-actions af-confirm" role="group" aria-label="Подтверждение возврата">
            <span>Вернуть билет?</span>
            <button className="af-text-button" onClick={confirmReturn} aria-disabled={busy}>
              {busy ? 'Возвращаем…' : 'Да, вернуть'}
            </button>
            <button
              ref={cancelButton}
              className="af-text-button"
              onClick={() => { if (!busy) setConfirming(false); }}
              aria-disabled={busy}
            >
              Нет
            </button>
          </div>
        ) : (
          <button
            ref={returnButton}
            className="af-text-button"
            onClick={() => {
              restoreFocus.current = true;
              setConfirming(true);
            }}
          >
            Вернуть билет
          </button>
        ))}
      <p className="af-form-message" role="alert">
        {error}
      </p>
    </li>
  );
}
