import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { statusLabels } from '../components/StaffWorkspace';
import { paths } from '../routes/paths';
import type { ManagedAccount, ReviewDecision, Submission } from '../types';
import { dateLabel } from '../utils/concerts';

export function AdminPage() {
  const [accounts, setAccounts] = useState(false);
  return (
    <>
      <div className="af-staff-switch" aria-label="Разделы кабинета" role="group">
        <button type="button" aria-pressed={!accounts} onClick={() => setAccounts(false)}>Заявки</button>
        <button type="button" aria-pressed={accounts} onClick={() => setAccounts(true)}>Аккаунты</button>
      </div>
      {accounts ? <AccountSearch /> : <ReviewQueue />}
    </>
  );
}

function ReviewQueue() {
  const [reviewed, setReviewed] = useState(false);
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [selected, setSelected] = useState<Submission | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.submissions(reviewed)
      .then((data) => { if (active) setRows(data); })
      .catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, [reviewed, attempt]);

  function reload() {
    setRows(null);
    setSelected(null);
    setAttempt((n) => n + 1);
  }

  function switchQueue(value: boolean) {
    if (reviewed === value) return;
    setReviewed(value);
    setError('');
    setNotice('');
    reload();
  }

  async function decide(entry: Submission, decision: ReviewDecision, comment: string) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await api.decideSubmission(entry.id, entry.revision, decision, comment);
      setNotice(decision === 'published' ? 'Афиша опубликована.' : 'Афиша возвращена артисту.');
      reload();
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.status === 409) reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="af-staff-grid" aria-label="Заявки на публикацию">
      <div className="af-staff-list">
        <div className="af-staff-switch" role="group" aria-label="Состояние заявок">
          <button type="button" aria-pressed={!reviewed} disabled={busy} onClick={() => switchQueue(false)}>На проверке</button>
          <button type="button" aria-pressed={reviewed} disabled={busy} onClick={() => switchQueue(true)}>Проверено</button>
        </div>
        <div className="af-staff-feedback">
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {!rows && !error && <p role="status">Загружаем заявки…</p>}
          <button type="button" className="af-text-button" disabled={busy} onClick={() => {
            setError('');
            reload();
          }}>Обновить список</button>
        </div>
        {rows?.length === 0 && <p className="af-muted">{reviewed ? 'Решений пока нет.' : 'Нет заявок на проверку.'}</p>}
        <ul>
          {rows?.map((row) => (
            <li key={row.id + ':' + row.revision}>
              <button type="button" aria-pressed={row.id === selected?.id && row.revision === selected.revision}
                disabled={busy} onClick={() => { setSelected(row); setError(''); setNotice(''); }}>
                <strong>{row.content.title}</strong>
                <span>{row.author} · {statusLabels[row.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {selected && (
        <SubmissionReview key={selected.id + ':' + selected.revision} entry={selected}
          busy={busy} onDecision={(decision, note) => void decide(selected, decision, note)} />
      )}
    </section>
  );
}

function SubmissionReview({ entry, busy, onDecision }: {
  entry: Submission;
  busy: boolean;
  onDecision: (decision: ReviewDecision, note: string) => void;
}) {
  const [comment, setComment] = useState('');
  const [confirming, setConfirming] = useState(false);
  const { content } = entry;
  return (
    <article className="af-staff-detail">
      <div className="af-staff-preview">
        <img src={content.cover} alt="" referrerPolicy="no-referrer" />
        <div>
          <p className="af-staff-status">{statusLabels[entry.status]}</p>
          <h2>{content.title}</h2>
          <p>{content.artist} · {content.kind}</p>
          <p>{dateLabel(content)} · {content.time}</p>
          <p>{content.city} · {content.place}</p>
          <p className="af-muted">Отправил(а) {entry.author}</p>
          <a href={content.source} target="_blank" rel="noreferrer">Страница организатора</a>
        </div>
      </div>
      <p className="af-staff-description">{content.desc}</p>
      {entry.comment && <p className="af-staff-note">Замечание · {entry.comment}</p>}
      {entry.moderator && <p className="af-muted">Проверил(а) {entry.moderator}</p>}
      {entry.status === 'published' && <Link to={paths.event(entry.id)}>Открыть в афише</Link>}
      {entry.status === 'pending' && (
        <div className="af-staff-decision">
          <label>
            Замечание для артиста
            <textarea rows={3} value={comment} maxLength={1000} disabled={busy}
              onChange={(event) => setComment(event.target.value)} />
          </label>
          <div className="af-staff-actions">
            {confirming ? (
              <>
                <button type="button" disabled={busy} onClick={() => onDecision('published', '')}>Подтвердить публикацию</button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Отмена</button>
              </>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => setConfirming(true)}>Опубликовать</button>
                <button type="button" disabled={busy || !comment.trim()} onClick={() => onDecision('returned', comment)}>
                  Вернуть на доработку
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

const roleLabels = { viewer: 'Зритель', artist: 'Артист', admin: 'Администратор' };

function AccountSearch() {
  const [query, setQuery] = useState('');
  const [account, setAccount] = useState<ManagedAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function search(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setAccount(null);
    setError('');
    setNotice('');
    try {
      setAccount(await api.findAccount(query));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(target: ManagedAccount) {
    const role = target.role === 'viewer' ? 'artist' : 'viewer';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setAccount(await api.setArtistRole(target.id, role));
      setNotice(role === 'artist' ? 'Роль артиста выдана.' : 'Роль артиста снята.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="af-staff-accounts">
      <form className="af-staff-account-form" onSubmit={(event) => void search(event)}>
        <label>
          Почта или номер аккаунта
          <input type="search" value={query} maxLength={254} required disabled={busy}
            autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button type="submit" className="af-staff-button" disabled={busy || !query.trim()}>Найти</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {account && (
        <div className="af-staff-account">
          <div>
            <h2>{account.name}</h2>
            <p className="af-muted">{account.email} · № {account.id}</p>
            <p className="af-staff-status">{roleLabels[account.role]}</p>
          </div>
          {account.role !== 'admin' && (
            <button type="button" className="af-staff-button" disabled={busy} onClick={() => void changeRole(account)}>
              {account.role === 'viewer' ? 'Выдать роль артиста' : 'Снять роль артиста'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
