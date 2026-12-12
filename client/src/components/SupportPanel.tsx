import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import type { SupportThread, SupportThreadSummary } from '../types';

export function SupportPanel({ queue = false }: { queue?: boolean }) {
  const [closed, setClosed] = useState(false);
  const [rows, setRows] = useState<SupportThreadSummary[] | null>(null);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api.supportThreads(queue, closed).then(
      (items) => { if (active) setRows(items); },
      (err) => { if (active) setError(errorText(err)); },
    );
    return () => { active = false; };
  }, [queue, closed, reload]);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function refresh() {
    setError('');
    setRows(null);
    setReload((value) => value + 1);
  }

  function create(event: FormEvent) {
    event.preventDefault();
    void act(async () => {
      const { id } = await api.createSupportThread(subject, body);
      setSubject('');
      setBody('');
      setReply('');
      setClosed(false);
      setThread(null);
      refresh();
      try {
        setThread(await api.supportThread(false, id));
      } catch {
        setError('Обращение № ' + id + ' создано. Не удалось загрузить переписку. Откройте обращение в списке.');
      }
    });
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (!thread) return;
    void act(async () => {
      setThread(await api.replyToSupportThread(queue, thread.id, reply));
      setReply('');
    });
  }

  return (
    <section className="af-staff-accounts af-support-panel" aria-label={queue ? 'Очередь техподдержки' : 'Мои обращения'}>
      {!queue && (
        <form className="af-profile-form" onSubmit={create}>
          <label>Тема<input required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
          <label>Сообщение<textarea required maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
          <button className="af-staff-button" disabled={busy || !subject.trim() || !body.trim()}>Создать обращение</button>
        </form>
      )}
      <div className="af-event-actions">
        <label>
          Статус{' '}
          <select value={closed ? 'closed' : 'open'} disabled={busy} onChange={(e) => {
            setClosed(e.target.value === 'closed');
            setThread(null);
            setReply('');
            refresh();
          }}>
            <option value="open">Открытые</option>
            <option value="closed">Закрытые</option>
          </select>
        </label>
        <button type="button" className="af-staff-button" disabled={busy} onClick={() => {
          if (!thread) return refresh();
          void act(async () => {
            setThread(await api.supportThread(queue, thread.id));
            refresh();
          });
        }}>Обновить</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p role="status">Загружаем обращения…</p>}
      {rows?.length === 0 && <p>Обращений нет.</p>}
      {!!rows?.length && (
        <ul>
          {rows.map((item) => (
            <li key={item.id}>
              <button type="button" className="af-text-button" disabled={busy}
                aria-pressed={thread?.id === item.id}
                onClick={() => void act(async () => {
                  setThread(await api.supportThread(queue, item.id));
                  setReply('');
                })}>
                № {item.id} · {item.subject}
              </button>
            </li>
          ))}
        </ul>
      )}
      {thread && (
        <article className="af-support-thread">
          <h3>{thread.subject}</h3>
          <p>{thread.closed ? 'Закрыто' : 'Открыто'}{queue && ' · Аккаунт № ' + thread.accountId}</p>
          <p className="af-support-message">{thread.body}</p>
          {thread.replies.map((item) => (
            <div key={item.id}>
              <strong>{item.staff ? 'Поддержка' : 'Автор обращения'}</strong>
              <p className="af-support-message">{item.body}</p>
            </div>
          ))}
          {!thread.closed && (
            <>
              <form className="af-profile-form" onSubmit={send}>
                <label>Ответ<textarea required maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} /></label>
                <button className="af-staff-button" disabled={busy || !reply.trim()}>Отправить ответ</button>
              </form>
              {queue && <button type="button" className="af-staff-button" disabled={busy}
                onClick={() => void act(async () => {
                  setThread(await api.closeSupportThread(thread.id));
                  refresh();
                })}>Закрыть обращение</button>}
            </>
          )}
        </article>
      )}
    </section>
  );
}
