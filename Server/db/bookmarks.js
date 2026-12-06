import { db } from './connection.js';

export function listBookmarks(accountId) {
  return db.prepare(`SELECT e.Id AS id,e.title,e.date,e.dateLabel,e.time,e.city,e.place
    FROM EventBookmarks b JOIN EventDetails e ON e.Id=b.ConcertId
    WHERE b.AccountId=? ORDER BY b.SavedAt DESC,e.Id`).all(accountId);
}

export function saveBookmark(accountId, concertId) {
  db.prepare(`INSERT INTO EventBookmarks(AccountId,ConcertId,SavedAt) VALUES (?,?,?)
    ON CONFLICT(AccountId,ConcertId) DO NOTHING`).run(accountId, concertId, Date.now());
}

export function deleteBookmark(accountId, concertId) {
  db.prepare('DELETE FROM EventBookmarks WHERE AccountId=? AND ConcertId=?').run(accountId, concertId);
}
