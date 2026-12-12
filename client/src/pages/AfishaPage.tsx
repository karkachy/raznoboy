import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { useSession } from '../auth/SessionContext';
import { Header } from '../components/Header';
import { Calendar } from '../components/Calendar';
import { Featured } from '../components/Featured';
import { ConcertCard } from '../components/ConcertCard';
import { EventCollections } from '../components/EventCollections';
import { paths, signInFor } from '../routes/paths';
import type { Concert } from '../types';
import { calendarLabel, filterConcerts, genres, splitByDate, today } from '../utils/concerts';

export interface CatalogState {
  events: Concert[] | null;
  error: string;
  retry: () => void;
}

const pageSize = 30;

function ConcertList({ events, id }: { events: Concert[]; id?: string }) {
  const [limit, setLimit] = useState(pageSize);
  return (
    <>
      <div className="af-cards" id={id}>
        {events.slice(0, limit).map((event) => (
          <ConcertCard key={event.id} event={event} />
        ))}
      </div>
      {events.length > limit && (
        <button className="af-text-button af-more-cards" onClick={() => setLimit(limit + pageSize)}>
          Показать ещё
        </button>
      )}
    </>
  );
}

export function AfishaPage() {
  const [events, setEvents] = useState<Concert[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('all');
  const [city, setCity] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const { session, error: sessionError, refresh } = useSession();
  const navigate = useNavigate();
  const { state } = useLocation();
  const favorites = Boolean(useMatch(paths.favorites)) || state?.from === paths.favorites;
  useEffect(() => {
    let current = true;
    setError('');
    api
      .events()
      .then((rows) => {
        if (current) setEvents(rows);
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  const day = today();
  const cities = [...new Set(events?.map((e) => e.city))].sort((a, b) => a.localeCompare(b, 'ru'));
  const savedIds = new Set(session?.savedConcerts?.map((concert) => concert.id));
  const catalog = favorites ? (events ?? []).filter((event) => savedIds.has(event.id)) : events ?? [];
  const matching = filterConcerts(catalog, query, favorites ? 'all' : genre, city);
  const selected = matching.filter((e) => !date || e.date === date);
  const { upcoming, archive } = splitByDate(selected, day);
  const featured = splitByDate(
    matching.filter((e) => genre !== 'all' || e.featured),
    day,
  );
  const count = favorites || query.trim() ? selected.length : upcoming.length;
  const hasFilters = Boolean(query.trim() || city || (!favorites && genre !== 'all') || date);
  const filterKey = JSON.stringify([favorites, query, genre, city, date]);
  function retry() {
    setAttempt((n) => n + 1);
  }
  function resetFilters() {
    setQuery('');
    if (!favorites) setGenre('all');
    setCity('');
    setDate(null);
  }
  return (
    <div id="afisha-concept" className="af">
      <Header
        query={query}
        city={city}
        cities={cities}
        onCity={(s) => {
          setCity(s);
          setDate(null);
        }}
        onQuery={(s) => {
          setQuery(s);
          setDate(null);
        }}
      />
      <nav className="af-wrap af-tabs" aria-label="Категории афиши">
        {Object.entries(genres).map(([key, label]) => (
          <button key={key} aria-pressed={!favorites && genre === key} onClick={() => {
            setGenre(key);
            if (favorites) navigate(paths.home);
          }}>
            {label}
          </button>
        ))}
        <button aria-pressed={favorites} onClick={() => {
          if (!favorites) navigate(paths.favorites);
        }}>
          Избранное
        </button>
      </nav>
      <main className="af-wrap af-main">
        {sessionError && (
          <p role="alert">
            {sessionError}{' '}
            <button className="af-text-button" onClick={() => void refresh()}>
              Повторить
            </button>
          </p>
        )}
        {favorites && !session?.user ? (
          <section id="af-agenda" className="af-agenda">
            <h2>Избранное</h2>
            {session ? (
              <div className="af-empty">
                <p>Войди, чтобы увидеть сохранённые концерты.</p>
                <Link className="af-text-button" to={signInFor(paths.favorites)} state={{ from: paths.favorites }}>
                  Войти
                </Link>
              </div>
            ) : !sessionError && <p role="status">Загружаем избранное…</p>}
          </section>
        ) : error ? (
          <p role="alert">
            {error}{' '}
            <button className="af-text-button" onClick={retry}>
              Повторить
            </button>
          </p>
        ) : !events ? (
          <p role="status">Загружаем афишу…</p>
        ) : (
          <>
            {!favorites && !query.trim() && (
              <Featured
                key={JSON.stringify([genre, city])}
                events={[...featured.upcoming, ...featured.archive]}
                all={events}
                today={day}
              />
            )}
            {(!favorites || savedIds.size > 0) && <Calendar today={day} date={date} select={setDate} />}
            <section id="af-agenda" className="af-agenda">
              <div className="af-head">
                <h2>
                  {favorites
                    ? 'Избранное'
                    : query.trim()
                      ? 'Результаты поиска'
                      : date
                        ? 'Афиша · ' + calendarLabel(date, { day: 'numeric', month: 'long' })
                        : 'Ближайшие события'}
                </h2>
                <p className="af-muted" role="status">
                  {count ? 'Событий: ' + count : ''}
                </p>
              </div>
              <ConcertList key={'upcoming:' + filterKey} events={upcoming} id="af-cards" />
              {!selected.length && (
                <div className="af-empty">
                  <p>
                    {favorites && !savedIds.size
                      ? 'Пока нет сохранённых концертов.'
                      : date ? 'На эту дату событий не найдено.' : 'Событий по выбранным фильтрам нет.'}
                  </p>
                  {hasFilters && (!favorites || savedIds.size > 0) && (
                    <button className="af-text-button af-reset-filters" onClick={resetFilters}>
                      Сбросить фильтры
                    </button>
                  )}
                </div>
              )}
              {!favorites && !hasFilters && <EventCollections events={events} today={day} />}
              {archive.length > 0 && (
                <div className="af-archive">
                  {!favorites && !upcoming.length && !query.trim() && (
                    <p className="af-empty">Ближайших событий пока нет.</p>
                  )}
                  <h2>Архив</h2>
                  <ConcertList key={'archive:' + filterKey} events={archive} />
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="af-wrap af-footer">
        <div className="af-logo-stage" role="img" aria-label="Вышитый знак афиши">
          <div className="af-logo-turn">
            <div className="af-logo-face af-logo-front">
              <img src="/art/gig-embroidered.png" alt="" width={640} height={379} />
            </div>
            <div className="af-logo-face af-logo-back">
              <img src="/art/gig-embroidered.png" alt="" width={640} height={379} />
            </div>
          </div>
        </div>
        <span>Афиши и фотографии со страниц организаторов.</span>
      </footer>
      <Outlet context={{ events, error, retry } satisfies CatalogState} />
    </div>
  );
}
