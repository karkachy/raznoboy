import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import { statusLabels } from '../components/StaffWorkspace';
import { paths } from '../routes/paths';
import type { Submission, SubmissionContent } from '../types';
import { genres } from '../utils/concerts';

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

export function ArtistPage() {
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    api.artistEvents()
      .then((data) => { if (active) setRows(data); })
      .catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, [attempt]);

  function open(entry?: Submission) {
    setError('');
    setNotice('');
    setEditor({ entry, content: entry?.content ?? empty });
  }

  function keep(entry: Submission) {
    setRows((current) => [entry, ...(current ?? []).filter((row) => row.id !== entry.id)]);
    setEditor({ entry, content: entry.content });
  }

  function edit(field: keyof SubmissionContent, value: string) {
    setEditor((current) => current && { ...current, content: { ...current.content, [field]: value } });
  }

  const modified = Boolean(editor && (!editor.entry ||
    (Object.keys(empty) as (keyof SubmissionContent)[]).some((key) => editor.content[key] !== editor.entry?.content[key])));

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
    <div className="af-staff-grid">
      <section className="af-staff-list" aria-label="Список моих концертов">
        <button type="button" className="af-staff-button" disabled={busy || !rows} onClick={() => open()}>Новая афиша</button>
        <div className="af-staff-feedback">
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {!rows && !error && <p role="status">Загружаем концерты…</p>}
          <button type="button" className="af-text-button" disabled={busy} onClick={() => {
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
      {editor && (
        <section className="af-staff-detail">
          <h2>{editor.entry?.content.title || 'Новая афиша'}</h2>
          {editor.entry && <p className="af-staff-status">{statusLabels[editor.entry.status]}</p>}
          {editor.entry?.comment && <p className="af-staff-note">Замечание · {editor.entry.comment}</p>}
          {editor.entry?.hasPublication && <Link to={paths.event(editor.entry.id)}>Открыть опубликованную афишу</Link>}
          <form className="af-staff-editor" noValidate onSubmit={(event) => { event.preventDefault(); void save(false); }}>
            <fieldset disabled={busy || editor.entry?.status === 'pending'}>
              {fields.map((definition) => {
                const { field, label } = definition;
                return (
                  <label key={field}>
                    {label}
                    <input name={field} type={'type' in definition ? definition.type : 'text'}
                      maxLength={'max' in definition ? definition.max : undefined}
                      value={editor.content[field]} onChange={(event) => edit(field, event.target.value)} />
                  </label>
                );
              })}
              <label>
                Музыкальное направление
                <select name="genre" value={editor.content.genre} onChange={(event) => edit('genre', event.target.value)}>
                  <option value="">Выберите направление</option>
                  {Object.entries(genres).filter(([id]) => id !== 'all').map(([id, label]) => (
                    <option value={id} key={id}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="af-staff-span">
                Описание
                <textarea name="desc" rows={5} maxLength={2500} value={editor.content.desc}
                  onChange={(event) => edit('desc', event.target.value)} />
              </label>
            </fieldset>
            {editor.entry?.status !== 'pending' && (
              <div className="af-staff-actions">
                <button type="submit" disabled={busy || !modified}>Сохранить черновик</button>
                <button type="button" disabled={busy || (editor.entry?.status === 'published' && !modified)}
                  onClick={() => void save(true)}>Отправить на проверку</button>
              </div>
            )}
          </form>
        </section>
      )}
    </div>
  );
}
