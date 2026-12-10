import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let root, server, db, origin;

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'raznoboy-platform-api-'));
  const web = path.join(root, 'web');
  await mkdir(web);
  await writeFile(path.join(web, 'index.html'), '<title>Разнобой</title><div id="root"></div>');
  await writeFile(path.join(web, 'app.js'), 'window.afisha = true;');
  process.env.AFISHA_WEB_ROOT = web;
  process.env.AFISHA_DATA_DIR = path.join(root, 'data');
  process.env.AFISHA_HOST = '127.0.0.1';
  process.env.PORT = '0';
  ({ server } = await import('../../../index.js'));
  ({ db } = await import('../../../db/connection.js'));
  if (!server.listening) await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  db.prepare('UPDATE EventDetails SET date=? WHERE Id=?').run('2099-11-25', 'machine');
});

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  db?.close();
  if (root && path.dirname(path.resolve(root)) === path.resolve(tmpdir()) &&
      path.basename(root).startsWith('raznoboy-platform-api-')) {
    await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

function sessionCookie(response) {
  const cookie = response.headers.getSetCookie().findLast((value) => /^Raznoboy\.NodeSession=\w/.test(value));
  assert.ok(cookie);
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  return cookie.split(';')[0];
}

async function api(route, { cookie, method = 'GET', body, status = 200 } = {}) {
  const headers = { Accept: 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (body) {
    headers['X-Afisha-Request'] = '1';
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(origin + '/api' + route, { method, headers, body: JSON.stringify(body) });
  assert.equal(response.status, status, method + ' ' + route);
  return response;
}

test('API-PL-01 — ссылки Web, Desktop и Mobile открывают SPA, ошибки API остаются JSON', async () => {
  const headers = { Accept: 'text/html' };
  for (const route of ['/', '/events/machine', '/profile']) {
    const response = await fetch(origin + route, { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type'), /^text\/html/);
    assert.match(await response.text(), /<div id="root"><\/div>/);
  }
  assert.equal(await (await fetch(origin + '/app.js')).text(), 'window.afisha = true;');
  assert.equal((await fetch(origin + '/missing.js', { headers })).status, 404);
  assert.equal((await fetch(origin + '/missing', { headers: { Accept: 'application/json' } })).status, 404);
  const missing = await fetch(origin + '/api/missing', { headers });
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get('Content-Type'), /^application\/json/);
  assert.equal((await fetch(origin + '/api/events')).headers.get('Cache-Control'), 'no-store');
});

test('API-PL-02 — один билет доступен в независимых сессиях трёх клиентов', async () => {
  const credentials = { email: 'platforms@example.org', name: 'Зритель', password: 'platform-test-password' };
  const web = sessionCookie(await api('/accounts', { method: 'POST', body: credentials, status: 201 }));
  const desktop = sessionCookie(await api('/login', { method: 'POST', body: credentials }));
  const mobile = sessionCookie(await api('/login', { method: 'POST', body: credentials }));
  assert.equal(new Set([web, desktop, mobile]).size, 3);

  const eventId = 'machine';
  const seat = { row: 2, number: 4 };
  const body = { requestId: randomUUID(), seat };
  const issued = await (await api('/tickets/' + eventId, { method: 'POST', body, cookie: web })).json();
  const ticket = issued.tickets[0];
  assert.deepEqual(ticket.seat, seat);
  for (const cookie of [desktop, mobile]) {
    const profile = await (await api('/session', { cookie })).json();
    assert.deepEqual(profile.tickets, [ticket]);
    const hall = await (await api('/tickets/' + eventId + '/seats', { cookie })).json();
    assert.ok(hall.occupied.some(({ row, number }) => row === seat.row && number === seat.number));
  }
  await api('/logout', { method: 'POST', body: {}, cookie: mobile });
  assert.equal((await (await api('/session', { cookie: mobile })).json()).user, null);
  assert.deepEqual((await (await api('/session', { cookie: desktop })).json()).tickets, [ticket]);
});
