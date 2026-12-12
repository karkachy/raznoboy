import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import { statusLabels } from '../components/StaffWorkspace';
import { paths } from '../routes/paths';
import type { Submission, SubmissionContent } from '../types';
import { dateLabel, genres } from '../utils/concerts';

const empty: SubmissionContent = {
  title: '', artist: '', genre: '', kind: '', city: '', place: '', date: '', time: '', desc: '', cover: '', source: '',
};
const fields = [
  { field: 'title', label: 'Название концерта', max: 160 },
  { field: 'artist', label: 'Исполнитель', max: 100 },
  { field: 'kind', label: 'Жанр или формат', max: 80 },
  { field: 'city', label: 'Город', max: 80 },
  { field: 'place', label: 'Площадка', max: 120 },
  { field: 'date', label: 'Дата', type: 'date' },
  { field: 'time', label: 'Время', type: 'time' },
  { field: 'cover', label: 'HTTPS-ссылка на обложку', max: 1200, type: 'url' },
  { field: 'source', label: 'HTTPS-ссылка на страницу организатора', max: 1200, type: 'url' },
] as const;
type Editor = { entry?: Submission; content: SubmissionContent };
type Field = (typeof fields)[number];

export function ArtistPage() {
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    editorTitle.current?.focus();
  }, [editor]);
  useEffect(() => {
    let active = true;
    api.artistEvents()
      .then((data) => { if (active) setRows(data); })
      .catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, [attempt]);

  function open(entry?: Submission) {
    if (entry && entry.id === editor?.entry?.id) return;
    if (!canLeaveEditor()) return;
    setError('');
    setNotice('');
    moveFocus.current = true;
    setEditor({ entry, content: entry?.content ?? empty });
  }

  function keep(entry: Submission) {
    setRows((current) => [entry, ...(current ?? []).filter((row) => row.id !== entry.id)]);
    setEditor({ entry, content: entry.content });
  }

  function edit(field: keyof SubmissionContent, value: string) {
    setEditor((current) => current && { ...current, content: { ...current.content, [field]: value } });
  }

  const dirty = Boolean(editor && (Object.keys(empty) as (keyof SubmissionContent)[])
    .some((key) => editor.content[key] !== (editor.entry?.content ?? empty)[key]));
  const modified = Boolean(editor && (!editor.entry || dirty));
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function canLeaveEditor() {
    return !dirty || window.confirm('Несохранённые изменения будут потеряны. Продолжить?');
  }

  function renderField(definition: Field) {
    const { field, label } = definition;
    return (
      <label key={field}>
        {label}
        <input name={field} type={'type' in definition ? definition.type : 'text'}
          maxLength={'max' in definition ? definition.max : undefined}
          value={editor?.content[field] ?? ''} onChange={(event) => edit(field, event.target.value)} />
      </label>
    );
  }

  async function save(submit: boolean) {
    if (!editor || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let entry = editor.entry;
      if (!entry || modified) {
        entry = entry
          ? await api.saveDraft(entry.id, entry.revision, editor.content)
          : await api.createDraft(editor.content);
        keep(entry);
      }
      if (submit) keep(await api.submitDraft(entry.id, entry.revision));
      setNotice(submit ? 'Афиша отправлена на проверку.' : 'Черновик сохранён.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="af-staff-grid af-artist-workspace">
      <section className="af-staff-list" aria-label="Список моих концертов">
        <button type="button" className="af-cta" disabled={busy || !rows} onClick={() => open()}>Новая афиша</button>
        <div className="af-staff-feedback">
          {!rows && !error && <p role="status">Загружаем концерты…</p>}
          <button type="button" className="af-text-button" disabled={busy} onClick={() => {
            if (!canLeaveEditor()) return;
            setError('');
            setNotice('');
            setAttempt((n) => n + 1);
            setEditor(null);
            setRows(null);
          }}>Обновить список</button>
        </div>
        {rows?.length === 0 && <p className="af-muted">У вас пока нет афиш.</p>}
        <ul>
          {rows?.map((row) => (
            <li key={row.id}>
              <button type="button" aria-pressed={editor?.entry?.id === row.id}
                disabled={busy} onClick={() => open(row)}>
                <strong>{row.content.title || 'Без названия'}</strong>
                <span>{statusLabels[row.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="af-staff-detail">
        {(error || notice) && (
          <div className="af-staff-feedback af-work-feedback">
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
          </div>
        )}
        {!editor ? (
          <p className="af-review-placeholder af-muted">
            {rows?.length ? 'Выберите афишу из списка или создайте новую.' : 'Создайте афишу, чтобы начать работу.'}
          </p>
        ) : (
          <>
            <header className="af-artist-heading">
              <h2 ref={editorTitle} tabIndex={-1}>{editor.entry?.content.title || 'Новая афиша'}</h2>
              {editor.entry && <p className="af-work-role">{statusLabels[editor.entry.status]}</p>}
              {dirty && <p className="af-muted">Есть несохранённые изменения</p>}
            </header>
            {editor.entry?.comment && <p className="af-staff-note af-work-feedback">Замечание · {editor.entry.comment}</p>}
            {editor.entry?.status === 'pending' ? (
              <PendingPreview key={editor.content.cover} content={editor.content} />
            ) : (
              <form className="af-staff-editor" noValidate onSubmit={(event) => { event.preventDefault(); void save(false); }}>
                <fieldset disabled={busy}>
                  <legend>О концерте</legend>
                  {fields.slice(0, 3).map(renderField)}
                  <label>
                    Музыкальное направление
                    <select name="genre" value={editor.content.genre} onChange={(event) => edit('genre', event.target.value)}>
                      <option value="">Выберите направление</option>
                      {Object.entries(genres).filter(([id]) => id !== 'all').map(([id, label]) => (
                        <option value={id} key={id}>{label}</option>
                      ))}
                    </select>
                  </label>
                </fieldset>
                <fieldset disabled={busy}>
                  <legend>Место и время</legend>
                  {fields.slice(3, 7).map(renderField)}
                </fieldset>
                <fieldset disabled={busy}>
                  <legend>Материалы</legend>
                  {fields.slice(7).map(renderField)}
                  <label className="af-staff-span">
                    Описание
                    <textarea name="desc" rows={5} maxLength={2500} value={editor.content.desc}
                      onChange={(event) => edit('desc', event.target.value)} />
                  </label>
                </fieldset>
                <div className="af-staff-actions af-artist-actions">
                  <button type="submit" disabled={busy || !modified}>Сохранить черновик</button>
                  <button type="button" className="af-cta" disabled={busy || (editor.entry?.status === 'published' && !modified)}
                    onClick={() => void save(true)}>Отправить на проверку</button>
                </div>
              </form>
            )}
            {editor.entry?.hasPublication && <Link to={paths.event(editor.entry.id)}>Открыть опубликованную афишу</Link>}
          </>
        )}
      </section>
    </div>
  );
}

function PendingPreview({ content }: { content: SubmissionContent }) {
  const [coverFailed, setCoverFailed] = useState(false);
  return (
    <>
      <p className="af-muted">Афиша отправлена. Редактирование снова станет доступно после решения.</p>
      <div className="af-staff-preview">
        {coverFailed ? <p className="af-muted">Обложка недоступна.</p> : (
          <img src={content.cover} alt="" referrerPolicy="no-referrer" onError={() => setCoverFailed(true)} />
        )}
        <div>
          <p>{content.artist} · {content.kind}</p>
          <p>{dateLabel(content)} · {content.time}</p>
          <p>{content.city} · {content.place}</p>
          <a href={content.source} target="_blank" rel="noreferrer">Страница организатора</a>
        </div>
      </div>
      <p className="af-staff-description">{content.desc}</p>
    </>
  );
}
