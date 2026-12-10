import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { baseUrl, db, request, credentials, register, setupApi } from './fixture.js';

setupApi();

test('консольный просмотр базы показывает таблицы, строки и ошибку неизвестной таблицы', () => {
  const script = fileURLToPath(new URL('../../../db/show.js', import.meta.url));
  const read = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.match(read(), /EventDetails/);
  assert.match(read('eventdetails'), /The Witcher in Concert/);
  assert.throws(() => read('UnknownTable'), { status: 1, stdout: /Нет такой таблицы/ });
});

test('каждый запрос к API записывается в лог-файл', async () => {
  const { logFile } = await import('../../../middleware/logger.js');
  const cookie = await register('logged-ticket-return');
  db.prepare('UPDATE EventDetails SET date=? WHERE Id=?').run('2999-11-20', 'witcher');
  const { data } = await request('POST', '/tickets/witcher', {
    cookie, body: { requestId: randomUUID(), seat: { row: 1, number: 1 } },
  });
  await request('DELETE', '/tickets/' + data.tickets[0].number, { cookie });
  await request('GET', '/events');
  await new Promise((done) => setTimeout(done, 100));
  const lines = readFileSync(logFile, 'utf8').trim().split('\n');
  assert.ok(lines.some((line) => / GET \/api\/events 200 [\d.]+ms guest$/.test(line)));
  assert.ok(lines.some((line) => / DELETE \/api\/tickets\/\d+ 200 [\d.]+ms user=\d+$/.test(line)));
});

test('битый JSON даёт 400, а сбой базы внутри маршрута — 500 и запись ERROR в лог', async () => {
  const res = await fetch(baseUrl + '/login', {
    method: 'POST', body: '{не json', headers: { 'X-Afisha-Request': '1', 'Content-Type': 'application/json' },
  });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'Проверьте запрос.' });

  const { logFile } = await import('../../../middleware/logger.js');
  const quiet = console.error;
  console.error = () => {};
  db.exec('ALTER TABLE EventDetails RENAME TO EventDetailsBroken');
  try {
    await request('GET', '/events', { status: 500 }).then(({ data }) =>
      assert.deepEqual(data, { error: 'Сервер не смог выполнить запрос.' }));
  } finally {
    db.exec('ALTER TABLE EventDetailsBroken RENAME TO EventDetails');
    console.error = quiet;
  }
  await new Promise((done) => setTimeout(done, 100));
  const log = readFileSync(logFile, 'utf8');
  assert.match(log, / ERROR GET \/api\/events /);
  assert.match(log, / GET \/api\/events 500 /);
  assert.equal((await request('GET', '/events')).data.length > 0, true);
});

test('клиент с другого порта получает разрешение CORS, чужой сайт — нет', async () => {
  const client = 'http://localhost:5173';
  const preflight = await fetch(baseUrl + '/account', {
    method: 'OPTIONS',
    headers: { Origin: client, 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'content-type, x-afisha-request' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), client);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
  assert.match(preflight.headers.get('access-control-allow-methods'), /PATCH/);
  const allowed = await fetch(baseUrl + '/events', { headers: { Origin: client } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), client);
  const stranger = await fetch(baseUrl + '/events', { headers: { Origin: 'https://evil.example' } });
  assert.equal(stranger.headers.get('access-control-allow-origin'), null);
  const home = await fetch(baseUrl.replace(/\/api$/, '/'));
  assert.equal((await home.json()).client, client);
});
