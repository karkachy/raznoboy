import { db } from './connection.js';
import { saveRating } from './viewer.js';

export function listReviews(eventId, accountId) {
  return db.prepare(
    `SELECT r.Id AS id, a.Name AS author, r.Body AS body, r.UpdatedAt AS updatedAt, av.ImageId AS avatar,
            r.AccountId IS ? AS mine, v.Score AS score
     FROM Reviews r JOIN Accounts a ON a.Id=r.AccountId
     LEFT JOIN AccountAvatars av ON av.AccountId=a.Id
     LEFT JOIN Votes v ON v.ConcertId=r.ConcertId AND v.AccountId=r.AccountId
     WHERE r.ConcertId=? ORDER BY r.UpdatedAt DESC, r.Id DESC`,
  ).all(accountId, eventId).map(({ avatar, ...review }) => ({
    ...review, mine: Boolean(review.mine), ...(avatar && { avatar }),
  }));
}

export function saveReview(eventId, accountId, body, score) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO Reviews (ConcertId, AccountId, Body, UpdatedAt) VALUES (?, ?, ?, ?)
       ON CONFLICT(ConcertId, AccountId) DO UPDATE
       SET Body=excluded.Body, UpdatedAt=excluded.UpdatedAt WHERE Body<>excluded.Body`,
    ).run(eventId, accountId, body, Date.now());
    if (score !== undefined) saveRating(eventId, accountId, score);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function deleteReview(eventId, accountId) {
  db.prepare('DELETE FROM Reviews WHERE ConcertId=? AND AccountId=?').run(eventId, accountId);
}
