const lengths = {
  title: 160, artist: 100, genre: 24, kind: 80, city: 80, place: 120,
  date: 10, time: 5, desc: 2500, cover: 1200, source: 1200,
};
const genres = new Set(['classical', 'modern', 'underground', 'soundtrack']);

export function draftInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const content = {};
  for (const [field, length] of Object.entries(lengths)) {
    const text = input[field] ?? '';
    if (typeof text !== 'string' || text.length > length || text.includes('\0')) return null;
    content[field] = text.trim();
  }
  return content;
}

function isHttpsLink(value) {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function submissionError(content) {
  if (Object.keys(lengths).some((field) => !content[field])) return 'Заполните все поля афиши.';
  if (!genres.has(content.genre)) return 'Выберите музыкальное направление.';
  const day = new Date(content.date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(content.date) || !Number.isFinite(+day) ||
      day.toISOString().slice(0, 10) !== content.date)
    return 'Укажите дату концерта.';
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(content.time)) return 'Укажите время концерта.';
  if (!isHttpsLink(content.cover) || !isHttpsLink(content.source))
    return 'Обложка и страница организатора должны быть HTTPS-ссылками.';
  return '';
}

export function validRevision(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function decisionInput(input) {
  const { revision, decision, comment = '' } = input ?? {};
  if (!validRevision(revision) || !['published', 'returned'].includes(decision) ||
      typeof comment !== 'string' || comment.length > 1000 || comment.includes('\0')) return null;
  const note = comment.trim();
  if (decision === 'returned' && !note) return null;
  return { revision, decision, comment: note };
}
