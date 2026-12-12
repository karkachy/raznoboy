import { db } from './connection.js';
import { listBookmarks } from './bookmarks.js';

export function snapshot(user) {
  const ratings = db
    .prepare(
      `WITH AllVotes AS (
    SELECT ConcertId, Score, NULL AS AccountId FROM SeedVotes
    UNION ALL SELECT ConcertId, Score, AccountId FROM Votes
  ) SELECT ConcertId AS eventId, ROUND(AVG(Score),1) AS average, COUNT(*) AS count,
      MAX(CASE WHEN AccountId=? THEN Score END) AS mine FROM AllVotes GROUP BY ConcertId`,
    )
    .all(user?.id ?? null);
  const tickets = user
    ? db
        .prepare(
          `SELECT t.Number AS number, t.ConcertId AS eventId, t.Title AS title,
    t.EventDate AS date, t.EventTime AS time, t.City AS city, t.Place AS place, t.RequestId AS requestId,
    s.RowNumber AS seatRow, s.SeatNumber AS seatNumber
    FROM Tickets t LEFT JOIN TicketSeats s ON s.TicketNumber=t.Number
    WHERE t.AccountId=? ORDER BY t.Number DESC`,
        )
        .all(user.id)
        .map(({ seatRow, seatNumber, ...ticket }) => ({
          ...ticket,
          seat: seatRow === null ? null : { row: seatRow, number: seatNumber },
        }))
    : [];
  const avatar = user && db.prepare('SELECT ImageId FROM AccountAvatars WHERE AccountId=?').get(user.id);
  return {
    user: user ? { name: user.name, role: user.role, ...(avatar && { avatar: avatar.ImageId }) } : null,
    ratings,
    tickets,
    savedConcerts: user ? listBookmarks(user.id) : [],
  };
}

export function saveRating(eventId, accountId, score) {
  db.prepare(
    `INSERT INTO Votes (ConcertId, AccountId, Score) VALUES (?,?,?)
    ON CONFLICT(ConcertId,AccountId) DO UPDATE SET Score=excluded.Score`,
  ).run(eventId, accountId, score);
}
export function occupiedSeats(eventId) {
  return db.prepare(
    'SELECT RowNumber AS row, SeatNumber AS number FROM TicketSeats WHERE ConcertId=? ORDER BY RowNumber, SeatNumber',
  ).all(eventId);
}
export function issueTicket(event, accountId, requestId, seat) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const ticket = db.prepare(
      `INSERT INTO Tickets (AccountId,ConcertId,RequestId,Title,EventDate,EventTime,City,Place)
       VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(AccountId,ConcertId,RequestId) DO NOTHING RETURNING Number`,
    ).get(accountId, event.id, requestId, event.title, event.date, event.time, event.city, event.place);
    // При повторном подтверждении остаётся уже выданный билет и его место.
    if (ticket) {
      const reservation = db.prepare(
        `INSERT INTO TicketSeats (TicketNumber,ConcertId,RowNumber,SeatNumber) VALUES (?,?,?,?)
         ON CONFLICT(ConcertId,RowNumber,SeatNumber) DO NOTHING`,
      ).run(ticket.Number, event.id, seat.row, seat.number);
      if (!reservation.changes) {
        db.exec('ROLLBACK');
        return false;
      }
    }
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
export function deleteRating(eventId, accountId) {
  db.prepare('DELETE FROM Votes WHERE ConcertId=? AND AccountId=?').run(eventId, accountId);
}
export function findTicket(number, accountId) {
  return db
    .prepare(`SELECT t.Number AS number, t.EventDate AS date, t.Title AS title, t.EventTime AS time,
      t.City AS city, t.Place AS place, s.RowNumber AS seatRow, s.SeatNumber AS seatNumber
      FROM Tickets t LEFT JOIN TicketSeats s ON s.TicketNumber=t.Number
      WHERE t.Number=? AND t.AccountId=?`)
    .get(number, accountId);
}
export function deleteTicket(number, accountId) {
  db.prepare('DELETE FROM Tickets WHERE Number=? AND AccountId=?').run(number, accountId);
}
