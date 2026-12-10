import { db } from './connection.js';

const threadColumns = 'Id AS id, AccountId AS accountId, Subject AS subject, Closed AS closed';

export function listThreads(accountId, closed) {
  return db.prepare(`SELECT ${threadColumns} FROM SupportThreads
    WHERE (? IS NULL OR AccountId=?) AND Closed=? ORDER BY Id DESC`).all(accountId, accountId, closed);
}

export function readThread(id, accountId) {
  const thread = db.prepare(`SELECT ${threadColumns}, Body AS body FROM SupportThreads
    WHERE Id=? AND (? IS NULL OR AccountId=?)`).get(id, accountId, accountId);
  if (!thread) return null;
  const replies = db.prepare(`SELECT Id AS id, Body AS body, Staff AS staff
    FROM SupportReplies WHERE ThreadId=? ORDER BY Id`).all(id);
  return { ...thread, replies };
}

export function createThread(accountId, subject, body) {
  return db.prepare('INSERT INTO SupportThreads (AccountId, Subject, Body) VALUES (?, ?, ?) RETURNING Id AS id')
    .get(accountId, subject, body);
}

export function replyToThread(id, body, staff) {
  return db.prepare(`INSERT INTO SupportReplies (ThreadId, Body, Staff)
    SELECT Id, ?, ? FROM SupportThreads WHERE Id=? AND Closed=0`).run(body, staff, id).changes;
}

export function closeThread(id) {
  return db.prepare('UPDATE SupportThreads SET Closed=1 WHERE Id=?').run(id).changes;
}
