import { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const tempRoot = path.resolve(tmpdir());
let directory, server;
export let db, baseUrl;

export function setupApi(prepare) {
  before(async () => {
    directory = mkdtempSync(path.join(tempRoot, 'raznoboy-test-'));
    process.env.AFISHA_DATA_DIR = directory;
    process.env.PORT = '0';
    process.env.CLIENT_ORIGIN = 'http://localhost:5173';
    // Импорт открывает SQLite, поэтому каталог задаётся заранее.
    ({ db } = await import('../../../db/connection.js'));
    ({ server } = await import('../../../index.js'));
    if (!server.listening) await once(server, 'listening');
    prepare?.(db);
    baseUrl = 'http://localhost:' + server.address().port + '/api';
  });

  after(async () => {
    if (server?.listening) await new Promise((done) => server.close(done));
    db?.close();
    if (directory && path.dirname(path.resolve(directory)) === tempRoot && path.basename(directory).startsWith('raznoboy-test-'))
      rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  });
}

export async function request(method, route, { body, cookie, status = 200 } = {}) {
  const headers = { 'X-Afisha-Request': '1' };
  if (cookie) headers.Cookie = cookie;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(baseUrl + route, { method, headers, body: JSON.stringify(body) });
  const data = await res.json();
  assert.equal(res.status, status, method + ' ' + route + ' — ' + JSON.stringify(data.error));
  const sessionCookie = res.headers.getSetCookie().map((value) => value.split(';')[0])
    .find((value) => /^Raznoboy\.NodeSession=.+/.test(value));
  return { data, cookie: sessionCookie };
}

export function credentials(tag) {
  return { name: 'Аня', email: tag + '@example.org', password: 'test-password-24' };
}

export async function register(tag) {
  const result = await request('POST', '/accounts', { body: credentials(tag), status: 201 });
  assert.ok(result.cookie);
  return result.cookie;
}

export async function staffAccount(tag, role) {
  const { createAccount, grantAdministrator, setArtistAccess } = await import('../../../db/accounts.js');
  const { beginSession } = await import('../../../middleware/session.js');
  const { hashPassword } = await import('../../../utils/passwords.js');
  const { name, email, password } = credentials(tag);
  const user = createAccount(name, email, await hashPassword(password));
  if (role === 'admin') grantAdministrator(user.id);
  if (role === 'artist') setArtistAccess(user.id, true);
  let cookie;
  beginSession({ cookies: {} }, {
    clearCookie() {},
    cookie(name, value) { cookie = name + '=' + value; },
  }, user);
  return { cookie, id: user.id };
}
