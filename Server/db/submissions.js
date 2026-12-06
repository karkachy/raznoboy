import { randomUUID } from 'node:crypto';
import { db } from './connection.js';

const fields = `s.Id AS id,s.Status AS status,s.Revision AS revision,s.Content AS content,
  s.UpdatedAt AS updatedAt,a.Name AS author,
  (SELECT CASE WHEN d.Decision='returned' THEN d.Comment END FROM SubmissionDecisions d WHERE d.SubmissionId=s.Id
    AND s.Status IN ('returned','draft') ORDER BY Revision DESC LIMIT 1) AS comment,
  EXISTS(SELECT 1 FROM EventDetails e WHERE e.Id=s.Id) AS hasPublication`;
const submissions = ' FROM EventSubmissions s JOIN Accounts a ON a.Id=s.OwnerId ';

function item(row) {
  return row && { ...row, content: JSON.parse(row.content), hasPublication: Boolean(row.hasPublication) };
}

export function listArtistEvents(owner) {
  return db.prepare('SELECT ' + fields + submissions + 'WHERE s.OwnerId=? ORDER BY s.UpdatedAt DESC')
    .all(owner).map(item);
}

export function artistEvent(id, owner) {
  return item(db.prepare('SELECT ' + fields + submissions + 'WHERE s.Id=? AND s.OwnerId=?').get(id, owner));
}

export function createDraft(owner, content) {
  const id = 'artist-' + randomUUID();
  db.prepare(`INSERT INTO EventSubmissions (Id, OwnerId, Status, Content, UpdatedAt)
    VALUES (?,?,'draft',?,?)`).run(id, owner, JSON.stringify(content), Date.now());
  return artistEvent(id, owner);
}

export function saveDraft(id, owner, revision, content) {
  return db.prepare(`UPDATE EventSubmissions
    SET Content=?, UpdatedAt=?, Revision=Revision+1, Status=CASE WHEN Status='published' THEN 'draft' ELSE Status END
    WHERE Id=? AND OwnerId=? AND Revision=? AND Status<>'pending'`)
    .run(JSON.stringify(content), Date.now(), id, owner, revision).changes > 0;
}

export function submitDraft(id, owner, revision) {
  const now = Date.now();
  return db.prepare(`UPDATE EventSubmissions SET Status='pending', Revision=Revision+1, UpdatedAt=?, SubmittedAt=?
    WHERE Id=? AND OwnerId=? AND Revision=? AND Status IN ('draft','returned')`)
    .run(now, now, id, owner, revision).changes > 0;
}

export function listSubmissions(reviewed) {
  if (reviewed) {
    return db.prepare(`SELECT s.Id AS id,d.Decision AS status,d.Revision AS revision,d.Content AS content,
      d.DecidedAt AS updatedAt,a.Name AS author,d.Comment AS comment,m.Name AS moderator,
      (d.Decision='published') AS hasPublication
      FROM SubmissionDecisions d JOIN EventSubmissions s ON s.Id=d.SubmissionId
      JOIN Accounts a ON a.Id=s.OwnerId JOIN Accounts m ON m.Id=d.ModeratorId
      ORDER BY d.DecidedAt DESC, d.Revision DESC`).all().map(item);
  }
  return db.prepare('SELECT ' + fields + submissions + "WHERE s.Status='pending' ORDER BY s.SubmittedAt")
    .all().map(item);
}

function publish(id, content) {
  const { title, artist, genre, kind, city, place, date, time, desc, cover, source } = content;
  db.prepare('INSERT OR IGNORE INTO Concerts (Id) VALUES (?)').run(id);
  db.prepare(`INSERT INTO EventDetails (Id,title,artist,genre,kind,city,place,date,time,description,cover,source,credit,featured)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)
    ON CONFLICT(Id) DO UPDATE SET title=excluded.title,artist=excluded.artist,genre=excluded.genre,
      kind=excluded.kind,city=excluded.city,place=excluded.place,date=excluded.date,time=excluded.time,
      description=excluded.description,cover=excluded.cover,source=excluded.source`)
    .run(id, title, artist, genre, kind, city, place, date, time, desc, cover, source, '');
  db.prepare('UPDATE Tickets SET Title=?, EventDate=?, EventTime=?, City=?, Place=? WHERE ConcertId=?')
    .run(title, date, time, city, place, id);
}

export function decideSubmission(id, moderator, { revision, decision, comment }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare(`UPDATE EventSubmissions SET Status=?, UpdatedAt=?
      WHERE Id=? AND Revision=? AND Status='pending' RETURNING Content AS content`)
      .get(decision, Date.now(), id, revision);
    if (!row) {
      const current = db.prepare('SELECT Revision AS revision, Status AS status FROM EventSubmissions WHERE Id=?').get(id);
      db.exec('COMMIT');
      return current ? { conflict: current } : null;
    }
    db.prepare(`INSERT INTO SubmissionDecisions
      (SubmissionId,Revision,ModeratorId,Decision,Comment,Content,DecidedAt) VALUES (?,?,?,?,?,?,?)`)
      .run(id, revision, moderator, decision, comment, row.content, Date.now());
    if (decision === 'published') publish(id, JSON.parse(row.content));
    db.exec('COMMIT');
    return { status: decision };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
