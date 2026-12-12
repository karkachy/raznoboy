import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { statusLabels } from '../components/StaffWorkspace';
import { SupportPanel } from '../components/SupportPanel';
import { paths } from '../routes/paths';
import type { ManagedAccount, ReviewDecision, Submission } from '../types';
import { dateLabel } from '../utils/concerts';

export function AdminPage() {
  const [section, setSection] = useState<'reviews' | 'accounts' | 'support'>('accounts');
  return (
    <>
      <div className="af-staff-switch" aria-label="Разделы кабинета" role="group">
        <button type="button" aria-pressed={section === 'accounts'} onClick={() => setSection('accounts')}>Аккаунты</button>
        <button type="button" aria-pressed={section === 'reviews'} onClick={() => setSection('reviews')}>Заявки</button>
        <button type="button" aria-pressed={section === 'support'} onClick={() => setSection('support')}>Поддержка</button>
      </div>
      {section === 'reviews' && <ReviewQueue />}
      {section === 'accounts' && <AccountSearch />}
      {section === 'support' && <SupportPanel queue />}
    </>
  );
}

function ReviewQueue() {
  const [load, setLoad] = useState<{ reviewed: boolean; preferredId?: string; advance?: boolean }>({ reviewed: false });
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [selected, setSelected] = useState<Submission | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const restoreListFocus = useRef(false);
  const { reviewed } = load;
  const loading = !rows && !error;

  useEffect(() => {
    let active = true;
    api.submissions(load.reviewed)
      .then((data) => {
        if (!active) return;
        const next = data.find((row) => row.id === load.preferredId) ?? (load.advance ? data[0] : null);
        setRows(data);
        setSelected(next ?? null);
        if (!next) setDetailOpen(false);
      })
      .catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, [load]);

  useEffect(() => {
    if (!detailOpen && restoreListFocus.current) {
      restoreListFocus.current = false;
      selectedButton.current?.focus();
    }
  }, [detailOpen]);

  function reload(preferredId?: string, advance = false) {
    setRows(null);
    setLoad({ reviewed, preferredId, advance });
  }

  function switchQueue(value: boolean) {
    if (reviewed === value) return;
    setError('');
    setNotice('');
    setRows(null);
    setSelected(null);
    setDetailOpen(false);
    setLoad({ reviewed: value });
  }

  async function decide(entry: Submission, decision: ReviewDecision, comment: string) {
    if (busy || !rows) return;
    const index = rows.findIndex((row) => row.id === entry.id);
    const neighbor = rows[index + 1] ?? rows[index - 1];
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await api.decideSubmission(entry.id, entry.revision, decision, comment);
      setNotice(decision === 'published' ? 'Афиша опубликована.' : 'Афиша возвращена артисту.');
      setSelected(null);
      reload(neighbor?.id, true);
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.status === 409) {
        setSelected(null);
        reload(entry.id);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="af-review-queue af-staff-grid" aria-label="Заявки на публикацию"
      data-show-detail={detailOpen && Boolean(selected)}>
      <div className="af-staff-feedback af-review-feedback">
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </div>
      <div className="af-staff-list af-review-sidebar">
        <div className="af-staff-switch" role="group" aria-label="Состояние заявок">
          <button type="button" aria-pressed={!reviewed} disabled={busy} onClick={() => switchQueue(false)}>На проверке</button>
          <button type="button" aria-pressed={reviewed} disabled={busy} onClick={() => switchQueue(true)}>Проверено</button>
        </div>
        <div className="af-review-toolbar">
          {rows && <span className="af-muted">Заявок: {rows.length}</span>}
          <button type="button" className="af-text-button" disabled={busy || loading} onClick={() => {
            setError('');
            reload(selected?.id);
          }}>Обновить список</button>
        </div>
        {loading && <p role="status">Загружаем заявки…</p>}
        {rows?.length === 0 && <p className="af-muted">{reviewed ? 'Решений пока нет.' : 'Нет заявок на проверку.'}</p>}
        <ul>
          {rows?.map((row) => (
            <li key={row.id}>
              <button type="button" aria-pressed={row.id === selected?.id}
                ref={row.id === selected?.id ? selectedButton : undefined}
                disabled={busy} onClick={() => {
                  setSelected(row);
                  setDetailOpen(true);
                  setError('');
                  setNotice('');
                }}>
                <strong>{row.content.title}</strong>
                <span>{row.author} · {statusLabels[row.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="af-review-workspace">
        {selected ? (
          <>
            <button type="button" className="af-text-button af-review-back" onClick={() => {
              restoreListFocus.current = true;
              setDetailOpen(false);
            }}>← К списку заявок</button>
            <SubmissionReview key={selected.id + ':' + selected.revision} entry={selected}
              focus={detailOpen} busy={busy || !rows}
              onDecision={(decision, note) => void decide(selected, decision, note)} />
          </>
        ) : (
          <p className="af-review-placeholder af-muted">
            {rows?.length ? 'Выберите заявку, чтобы открыть афишу.' : 'Нет открытой заявки.'}
          </p>
        )}
      </div>
    </section>
  );
}

function SubmissionReview({ entry, busy, focus, onDecision }: {
  entry: Submission;
  busy: boolean;
  focus: boolean;
  onDecision: (decision: ReviewDecision, note: string) => void;
}) {
  const [comment, setComment] = useState('');
  const [confirming, setConfirming] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) title.current?.focus(); }, [focus]);
  const { content } = entry;
  return (
    <article className="af-staff-detail">
      <div className="af-staff-preview">
        <img src={content.cover} alt="" referrerPolicy="no-referrer" />
        <div>
          <p className="af-staff-status">{statusLabels[entry.status]}</p>
          <h2 ref={title} tabIndex={-1}>{content.title}</h2>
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
                <button type="button" className="af-cta" disabled={busy}
                  onClick={() => onDecision('published', '')}>Подтвердить публикацию</button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Отмена</button>
              </>
            ) : (
              <>
                <button type="button" className="af-cta" disabled={busy}
                  onClick={() => setConfirming(true)}>Опубликовать</button>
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

const roleLabels = { viewer: 'Зритель', artist: 'Артист', admin: 'Администратор', support: 'Сотрудник поддержки' };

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

  async function changeRole(target: ManagedAccount, kind: 'artist' | 'support') {
    const grant = target.role === 'viewer';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = kind === 'artist'
        ? await api.setArtistRole(target.id, grant ? 'artist' : 'viewer')
        : await api.setSupportRole(target.id, grant ? 'support' : 'viewer');
      setAccount(updated);
      const label = kind === 'artist' ? 'Роль артиста' : 'Роль сотрудника поддержки';
      setNotice(label + (grant ? ' выдана.' : ' снята.'));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="af-staff-accounts af-admin-accounts" aria-label="Управление аккаунтами">
      <form className="af-staff-account-form" onSubmit={(event) => void search(event)}>
        <label>
          Почта или номер аккаунта
          <input type="search" value={query} maxLength={254} required disabled={busy}
            autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button type="submit" className="af-cta" disabled={busy || !query.trim()}>Найти</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {account && (
        <article className="af-staff-account">
          <div className="af-admin-account-identity">
            <div>
              <h2>{account.name}</h2>
              <p className="af-muted">{account.email} · № {account.id}</p>
            </div>
            <p className="af-work-role">Текущая роль · <strong>{roleLabels[account.role]}</strong></p>
          </div>
          <div className="af-staff-actions af-admin-role-actions" aria-label="Действия с ролью">
            {['viewer', 'artist'].includes(account.role) && (
              <button type="button" className="af-staff-button" disabled={busy} onClick={() => void changeRole(account, 'artist')}>
                {account.role === 'viewer' ? 'Выдать роль артиста' : 'Снять роль артиста'}
              </button>
            )}
            {['viewer', 'support'].includes(account.role) && (
              <button type="button" className="af-staff-button" disabled={busy} onClick={() => void changeRole(account, 'support')}>
                {account.role === 'viewer' ? 'Выдать роль сотрудника поддержки' : 'Снять роль сотрудника поддержки'}
              </button>
            )}
            {account.role === 'admin' && <p className="af-muted">Роль администратора меняется на сервере.</p>}
          </div>
        </article>
      )}
    </section>
  );
}
