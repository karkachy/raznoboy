import { createHash } from 'node:crypto';
import { db } from '../db/connection.js';
import { issueSessionToken, readSessionToken } from '../utils/session-token.js';

const cookie = 'Raznoboy.NodeSession';
// Идентификатор из открытой части JWT не должен работать как старый токен.
const digest = (id, accountId) => createHash('sha256').update(accountId === null ? id : 'jwt:' + id).digest('hex');
const options = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });

export function readSession(req, res, next) {
  const session = readSessionToken(req.cookies[cookie]);
  req.user =
    session
      ? db
          .prepare(
            `SELECT a.Id AS id,a.Name AS name,COALESCE(r.Role,'viewer') AS role
    FROM Sessions s JOIN Accounts a ON a.Id=s.AccountId
    LEFT JOIN AccountRoles r ON r.AccountId=a.Id
    WHERE TokenHash=? AND ExpiresAt>? AND (? IS NULL OR s.AccountId=?)`,
          )
          .get(digest(session.id, session.accountId), Date.now(), session.accountId, session.accountId)
      : null;
  next();
}
export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Для этого действия войдите в аккаунт.' });
  next();
}
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return requireUser(req, res, next);
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'У аккаунта нет доступа к этому разделу.' });
    next();
  };
}
export function endSession(req, res) {
  const session = readSessionToken(req.cookies[cookie]);
  if (session)
    db.prepare('DELETE FROM Sessions WHERE TokenHash=? AND (? IS NULL OR AccountId=?)')
      .run(digest(session.id, session.accountId), session.accountId, session.accountId);
  res.clearCookie(cookie, options(req));
}
export function beginSession(req, res, user) {
  endSession(req, res);
  const { id, token, expiresAt } = issueSessionToken(user.id);
  db.prepare('DELETE FROM Sessions WHERE ExpiresAt<=?').run(Date.now());
  db.prepare('INSERT INTO Sessions VALUES (?,?,?)').run(digest(id, user.id), user.id, expiresAt);
  res.cookie(cookie, token, { ...options(req), maxAge: expiresAt - Date.now() });
}
