import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { api, API_URL, ApiError, errorText } from '../api';
import { paths } from '../routes/paths';
import { PageDialog } from '../components/PageDialog';
import { BookmarkButton } from '../components/BookmarkButton';
import { SupportPanel } from '../components/SupportPanel';
import { Avatar } from '../components/Avatar';
import { avatarImage } from '../utils/avatarImage';
import { dateLabel, today } from '../utils/concerts';
import type { Concert, Ticket } from '../types';
import type { CatalogState } from './AfishaPage';

const ticketNumber = (n: number) => 'RZ-' + String(n).padStart(6, '0');
export function ProfilePage() {
  const { session, update, refresh } = useSession();
  const navigate = useNavigate();
  const { state } = useLocation();
  const catalog = useOutletContext<CatalogState | null>();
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
  const { user, tickets } = session;
  const issued = !notice && session.tickets.some((t) => t.number === state?.issued);
  const saved = session.savedConcerts ?? [];
  const events = new Map(catalog?.events?.map((event) => [event.id, event]));
  const day = today();
  const upcoming = tickets.filter((ticket) => ticket.date >= day);
  const past = tickets.filter((ticket) => ticket.date < day);
  return (
    <PageDialog title="Профиль" className="af-profile-dialog" monochromeBackground>
      <header className="af-profile-header">
        <div className="af-profile-identity">
          <Avatar name={user.name} image={user.avatar} />
          <div className="af-profile-person">
            <NameEditor key={user.name} name={user.name} />
            <AvatarEditor hasImage={Boolean(user.avatar)} />
          </div>
        </div>
        <div className="af-profile-controls">
          {user.role === 'admin' && <Link className="af-text-button" to={paths.admin}>Кабинет администратора</Link>}
          {user.role === 'artist' && <Link className="af-text-button" to={paths.artist}>Мои концерты</Link>}
          <button type="button" className="af-text-button" onClick={logout} disabled={busy}>Выйти</button>
        </div>
        {error && <p className="af-profile-error" role="alert">{error}</p>}
      </header>
      <div className="af-profile-layout">
        <section className="af-profile-tickets" aria-labelledby="af-tickets-title">
          <h3 id="af-tickets-title">Мои билеты</h3>
          {issued && <p className="af-ticket-issued" role="status">Билет № {ticketNumber(state.issued)} оформлен.</p>}
          {notice && <p className="af-ticket-issued" role="status">{notice}</p>}
          {!tickets.length && <p className="af-muted">Здесь появятся билеты после покупки.</p>}
          {upcoming.length > 0 && (
            <ul>
              {upcoming.map((ticket) => (
                <TicketRow key={ticket.number} ticket={ticket} event={events.get(ticket.eventId)} refundable
                  onReturned={() => setNotice('Билет № ' + ticketNumber(ticket.number) + ' возвращён.')} />
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <section className="af-profile-past" aria-labelledby="af-past-title">
              <h4 id="af-past-title">Прошедшие концерты</h4>
              <ul>
                {past.map((ticket) => <TicketRow key={ticket.number} ticket={ticket} event={events.get(ticket.eventId)} />)}
              </ul>
            </section>
          )}
        </section>
        <div className="af-profile-aside">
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
          <div className="af-profile-help">
            <details onToggle={(event) => setSupportOpen(event.currentTarget.open)}>
              <summary>Мои обращения в поддержку</summary>
              {supportOpen && <SupportPanel />}
            </details>
            {user.role === 'support' && (
              <details onToggle={(event) => setQueueOpen(event.currentTarget.open)}>
                <summary>Очередь техподдержки</summary>
                {queueOpen && <SupportPanel queue />}
              </details>
            )}
          </div>
        </div>
      </div>
    </PageDialog>
  );
}

function AvatarEditor({ hasImage }: { hasImage: boolean }) {
  const { update } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(file?: File) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      update(file ? await api.setAvatar(await avatarImage(file)) : await api.removeAvatar());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="af-profile-avatar-editor">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void change(file);
        }} />
      <button type="button" className="af-text-button" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Сохраняем…' : hasImage ? 'Сменить аватар' : 'Добавить аватар'}
      </button>
      {hasImage && <button type="button" className="af-text-button" disabled={busy}
        onClick={() => void change()}>Удалить аватар</button>}
      {error && <p role="alert" className="af-profile-error">{error}</p>}
    </div>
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
function TicketRow({ ticket, event, refundable = false, onReturned }: {
  ticket: Ticket;
  event?: Concert;
  refundable?: boolean;
  onReturned?: () => void;
}) {
  const { update, refresh } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const returnButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [coverFailed, setCoverFailed] = useState(false);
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
      onReturned?.();
      update(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await refresh();
      else setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <li className="af-profile-ticket">
      {event?.cover && !coverFailed && (
        <img className="af-profile-cover" src={event.cover} alt="" loading="lazy"
          style={{ objectPosition: event.coverPosition || undefined }} onError={() => setCoverFailed(true)} />
      )}
      <div className="af-profile-ticket-info">
        <small className="af-kicker">Билет № {ticketNumber(ticket.number)}</small>
        <h4>{event ? <Link to={paths.event(ticket.eventId)}>{ticket.title}</Link> : ticket.title}</h4>
        <p className="af-muted">{[dateLabel(ticket), ticket.time].filter(Boolean).join(' · ')}</p>
        <p className="af-muted">
          {ticket.city} · {ticket.place}
        </p>
        {ticket.seat && <p className="af-ticket-seat">Ряд {ticket.seat.row}, место {ticket.seat.number}</p>}
        <div className="af-profile-ticket-actions">
          <a className="af-text-button" href={API_URL + '/tickets/' + ticket.number + '/pdf'}>Скачать PDF</a>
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
        </div>
        {error && <p className="af-form-message" role="alert">{error}</p>}
      </div>
    </li>
  );
}
