import { readFileSync } from 'node:fs';
import { db } from './connection.js';

const media = JSON.parse(readFileSync(new URL('./seeds/media.json', import.meta.url), 'utf8'));
const fields =
  'Id AS id,title,genre,kind,city,date,time,place,cover,artist,description AS desc,source,credit,featured,ticketUrl,coverPosition,dateLabel';
export function listEvents() {
  return db
    .prepare('SELECT ' + fields + ' FROM EventDetails ORDER BY rowid')
    .all()
    .map((event) => ({ ...event, featured: Boolean(event.featured), media: media[event.id] }));
}
export function findEvent(id) {
  return db.prepare('SELECT ' + fields + ' FROM EventDetails WHERE Id=?').get(id);
}
