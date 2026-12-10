import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db } from '../db/connection.js';
import { sessionLifetime } from '../config.js';

const issuer = 'raznoboy';
const algorithm = 'HS256';
const sessionIdPattern = /^[a-f0-9]{64}$/;
let signingKey;

function key() {
  if (!signingKey) {
    db.prepare('INSERT OR IGNORE INTO SessionSigningKey (Id, SigningKey) VALUES (1, ?)').run(randomBytes(32));
    const { SigningKey } = db.prepare('SELECT SigningKey FROM SessionSigningKey WHERE Id=1').get();
    signingKey = Buffer.from(SigningKey);
  }
  return signingKey;
}

export function issueSessionToken(accountId) {
  const id = randomBytes(32).toString('hex');
  const expiresAt = Math.floor((Date.now() + sessionLifetime) / 1000) * 1000;
  const token = jwt.sign({ exp: expiresAt / 1000 }, key(), {
    algorithm, issuer, subject: String(accountId), jwtid: id,
  });
  return { id, token, expiresAt };
}

export function readSessionToken(token) {
  if (typeof token !== 'string' || token.length > 1024) return null;
  // Старые сессии действуют до исходного срока. Новые выдаются только как JWT.
  if (sessionIdPattern.test(token)) return { id: token, accountId: null };
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const secret = key();
  let claims;
  try {
    claims = jwt.verify(token, secret, { algorithms: [algorithm], issuer });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
  if (typeof claims !== 'object' || !Number.isInteger(claims.exp) ||
      typeof claims.jti !== 'string' || !sessionIdPattern.test(claims.jti) ||
      typeof claims.sub !== 'string' || !/^\d+$/.test(claims.sub)) return null;
  const accountId = Number(claims.sub);
  return Number.isSafeInteger(accountId) && accountId > 0 ? { id: claims.jti, accountId } : null;
}
