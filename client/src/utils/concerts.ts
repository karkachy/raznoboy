import type { Concert } from '../types';

export const genres = {
  all: 'Вся музыка',
  classical: 'Классика',
  modern: 'Электроника',
  underground: 'Андеграунд',
  soundtrack: 'Саундтреки',
};
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Novosibirsk' }).format(new Date());
export function calendarLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}
const eventDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
export function dateLabel(event: { date: string; dateLabel?: string | null }) {
  return event.dateLabel || eventDateFormat.format(new Date(event.date + 'T12:00:00Z'));
}
export function calendarDays(first: string) {
  const date = new Date(first + 'T12:00:00Z');
  const year = date.getUTCFullYear(),
    month = date.getUTCMonth() + 2;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const until = Date.UTC(year, month, Math.min(lastDay, date.getUTCDate()), 12);
  const result: string[] = [];
  for (; date.getTime() <= until; date.setUTCDate(date.getUTCDate() + 1))
    result.push(date.toISOString().slice(0, 10));
  return result;
}
const normalize = (text: string) =>
  text
    .trim()
    .toLocaleLowerCase('ru')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
export function filterConcerts(events: Concert[], query: string, genre: string, city: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return events.filter((event) => {
    if (city && event.city !== city) return false;
    if (genre !== 'all' && event.genre !== genre) return false;
    if (!words.length) return true;
    const searchable = normalize([event.title, event.kind, event.place, event.artist, event.city].join(' '));
    return words.every((word) => searchable.includes(word));
  });
}
export function splitByDate(events: Concert[], day: string) {
  const upcoming = events.filter((e) => e.date >= day).sort((a, b) => a.date.localeCompare(b.date));
  const archive = events.filter((e) => e.date < day).sort((a, b) => b.date.localeCompare(a.date));
  return { upcoming, archive };
}
export const formatRating = (value: number) =>
  value.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ratingScale = [
  { score: 1.4, color: '#ff5664' },
  { score: 2, color: '#ff974a' },
  { score: 3, color: '#ffd051' },
  { score: 4, color: '#e9f461' },
  { score: 4.65, color: '#d6fb63' },
];

export function ratingColor(score: number) {
  const next = ratingScale.findIndex((point) => point.score > score);
  if (next === 0) return ratingScale[0].color;
  if (next === -1) return ratingScale[ratingScale.length - 1].color;

  const lower = ratingScale[next - 1];
  const upper = ratingScale[next];
  const weight = (upper.score - score) / (upper.score - lower.score) * 100;
  return `color-mix(in srgb, ${lower.color} ${weight.toFixed(1)}%, ${upper.color})`;
}
