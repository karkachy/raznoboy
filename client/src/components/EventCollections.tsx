import { Link } from 'react-router-dom';
import { paths } from '../routes/paths';
import type { Concert } from '../types';
import { dateLabel } from '../utils/concerts';
import { Poster } from './Poster';

const collections = [
  { title: 'После полуночи', ids: ['explity', 'polar', 'soenda'] },
  { title: 'На грани шума', ids: ['shoegazer', 'crystallize', 'machine'] },
  { title: 'Музыка из игр и мультов', ids: ['witcher', 'nier', 'garden'] },
];

export function EventCollections({ events, today }: { events: Concert[]; today: string }) {
  const catalog = new Map(events.map((event) => [event.id, event]));
  const groups = collections.map(({ title, ids }) => ({
    title,
    events: ids.map((id) => catalog.get(id)).filter((event): event is Concert => Boolean(event)),
  })).filter((group) => group.events.length > 0);

  if (!groups.length) return null;
  return (
    <section className="af-collections" aria-labelledby="af-collections-title">
      <h2 id="af-collections-title">Подборки</h2>
      <div className="af-collections-grid">
        {groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.events.map((event) => (
                <li key={event.id}>
                  <Link className="af-collection-concert" to={paths.event(event.id)}>
                    <Poster event={event} lazy />
                    <span>
                      <strong>{event.title}</strong>
                      <small>{event.date < today ? 'Архив' : dateLabel(event)} · {event.city}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
