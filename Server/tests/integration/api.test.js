import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tempRoot = path.resolve(tmpdir());
let directory, db, server, baseUrl;

before(async () => {
  directory = mkdtempSync(path.join(tempRoot, 'raznoboy-test-'));
  process.env.AFISHA_DATA_DIR = directory;
  process.env.PORT = '0';
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';
  // Импорт открывает SQLite, поэтому каталог задаётся заранее.
  ({ db } = await import('../../db/connection.js'));
  ({ server } = await import('../../index.js'));
  if (!server.listening) await once(server, 'listening');
  const setDate = db.prepare('UPDATE EventDetails SET date=? WHERE Id=?');
  assert.equal(setDate.run('2999-11-20', 'witcher').changes, 1);
  assert.equal(setDate.run('2000-05-13', 'skrillex').changes, 1);
  baseUrl = 'http://localhost:' + server.address().port + '/api';
});

after(async () => {
  if (server?.listening) await new Promise((done) => server.close(done));
  db?.close();
  if (directory && path.dirname(path.resolve(directory)) === tempRoot && path.basename(directory).startsWith('raznoboy-test-'))
    rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

async function request(method, route, { body, cookie, status = 200 } = {}) {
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

function credentials(tag) {
  return { name: 'Аня', email: tag + '@example.org', password: 'test-password-24' };
}

async function register(tag) {
  const result = await request('POST', '/accounts', { body: credentials(tag), status: 201 });
  assert.ok(result.cookie);
  return result.cookie;
}

test('регистрация открывает сессию, повтор почты отклоняется, после выхода нужен верный пароль', async () => {
  const body = credentials('login');
  const cookie = await register('login');
  const current = await request('GET', '/session', { cookie });
  assert.deepEqual(current.data.user, { name: body.name, role: 'viewer' });
  await request('POST', '/accounts', { body: { ...body, email: body.email.toUpperCase() }, status: 409 });
  await request('POST', '/logout', { cookie });
  assert.equal((await request('GET', '/session', { cookie })).data.user, null);
  await request('POST', '/login', { body: { ...body, password: 'wrong-password' }, status: 401 });
  const login = await request('POST', '/login', { body });
  assert.ok(login.cookie);
  assert.deepEqual((await request('GET', '/session', { cookie: login.cookie })).data.user, { name: body.name, role: 'viewer' });
});

test('повреждённый хеш пароля даёт 401 при входе и не создаёт сессию', async () => {
  const body = credentials('damaged-password');
  const inserted = db.prepare('INSERT INTO Accounts (Name, Email, PasswordHash) VALUES (?, ?, ?)').run(
    body.name, body.email, 'scrypt:',
  );
  const { data, cookie } = await request('POST', '/login', { body, status: 401 });
  assert.equal(data.error, 'Неверная почта или пароль.');
  assert.equal(cookie, undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM Sessions WHERE AccountId=?').get(inserted.lastInsertRowid).count, 0);
});

test('гость может читать каталог, для покупки и оценки требуется вход', async () => {
  const { data } = await request('GET', '/events');
  assert.ok(data.some((event) => event.id === 'witcher' && event.title === 'The Witcher in Concert'));
  await request('POST', '/tickets/witcher', { body: { requestId: randomUUID() }, status: 401 });
  await request('PUT', '/ratings/witcher', { body: { score: 5 }, status: 401 });
});

test('у каждого концерта есть видео и фотографии, которые клиент может загрузить', async () => {
  const { data } = await request('GET', '/events');
  for (const event of data) {
    const { video, photos } = event.media;
    assert.match(video.id, video.playlist ? /^[\w-]{20,}$/ : /^[\w-]{11}$/);
    assert.ok(video.title && video.note);
    assert.ok(photos.length >= 2, event.title);
    for (const photo of photos) {
      assert.match(photo.src, /^\/gallery\/[a-z0-9-]+\.avif$/);
      assert.ok(photo.credit);
      assert.equal(new URL(photo.source).protocol, 'https:');
      const asset = new URL('../../../client/public' + photo.src, import.meta.url);
      assert.ok(readFileSync(asset).length > 0);
    }
  }
});

test('отзыв со звёздами читают все, изменить и удалить можно только собственный', async () => {
  const route = '/reviews/witcher';
  const body = { body: '  Сильное исполнение.\nОсобенно понравились струнные.  ' };
  assert.deepEqual((await request('GET', route)).data, []);
  await request('PUT', route, { body, status: 401 });
  await request('DELETE', route, { status: 401 });

  const cookie = await register('review-author');
  for (const invalidText of ['   ', 'x'.repeat(1001), 'текст\u0000после', 12]) {
    await request('PUT', route, { cookie, body: { body: invalidText }, status: 400 });
  }
  await request('GET', '/reviews/missing-event', { status: 404 });
  await request('PUT', route, { cookie, body: { ...body, score: 6 }, status: 400 });
  const first = (await request('PUT', route, { cookie, body: { ...body, score: 4 } })).data;
  assert.equal(first.length, 1);
  assert.deepEqual(first[0], {
    id: first[0].id,
    author: 'Аня',
    body: body.body.trim(),
    updatedAt: first[0].updatedAt,
    mine: true,
    score: 4,
  });
  const publicReviews = [{ ...first[0], mine: false }];
  assert.deepEqual((await request('GET', route)).data, publicReviews);
  assert.deepEqual((await request('GET', '/reviews/machine')).data, []);

  const other = await register('review-reader');
  assert.deepEqual((await request('DELETE', route, { cookie: other })).data, publicReviews);
  const updated = (await request('PUT', route, { cookie, body: { body: 'Пришёл бы ещё раз.', score: 5 } })).data;
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, first[0].id);
  assert.equal(updated[0].body, 'Пришёл бы ещё раз.');
  assert.equal(updated[0].score, 5);
  const { data } = await request('GET', '/session', { cookie });
  assert.equal(data.ratings.find((rating) => rating.eventId === 'witcher').count, 11);
  await request('PUT', '/ratings/witcher', { cookie, body: { score: 2 } });
  assert.equal((await request('GET', route)).data[0].score, 2);
  await request('DELETE', '/ratings/witcher', { cookie });
  assert.equal((await request('GET', route)).data[0].score, null);
  assert.deepEqual((await request('DELETE', route, { cookie })).data, []);
});

test('отклоняет неполные данные и даёт зарегистрироваться с исправленными', async () => {
  const body = credentials('validation');
  for (const fields of [{ name: ' ' }, { email: 'wrong-email' }, { password: 'short' }]) {
    await request('POST', '/accounts', { body: { ...body, ...fields }, status: 400 });
  }
  await request('POST', '/login', { body: { email: body.email }, status: 400 });
  const cookie = await register('validation');
  assert.deepEqual((await request('GET', '/session', { cookie })).data.user, { name: body.name, role: 'viewer' });
});

test('консольный просмотр базы показывает таблицы, строки и ошибку неизвестной таблицы', () => {
  const script = fileURLToPath(new URL('../../db/show.js', import.meta.url));
  const read = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.match(read(), /EventDetails/);
  assert.match(read('eventdetails'), /The Witcher in Concert/);
  assert.throws(() => read('UnknownTable'), { status: 1, stdout: /Нет такой таблицы/ });
});

test('повтор подтверждения сохраняет номер, отдельная покупка выдаёт второй билет, другой аккаунт их не видит', async () => {
  const cookie = await register('buyer');
  const requestId = randomUUID();
  const purchase = (key, number = 1) => request('POST', '/tickets/witcher', {
    body: { requestId: key, seat: { row: 1, number } },
    cookie,
  });
  const [first, retry] = await Promise.all([purchase(requestId), purchase(requestId)]);
  assert.equal(first.data.tickets.length, 1);
  assert.deepEqual(retry.data.tickets, first.data.tickets);
  const ticket = first.data.tickets[0];
  assert.ok(ticket.number > 0);
  assert.equal(ticket.title, 'The Witcher in Concert');
  assert.equal(ticket.requestId, requestId);
  assert.deepEqual(ticket.seat, { row: 1, number: 1 });

  const second = await purchase(randomUUID(), 2);
  assert.equal(second.data.tickets.length, 2);
  assert.equal(new Set(second.data.tickets.map((item) => item.number)).size, 2);
  await request('POST', '/logout', { cookie });
  const login = await request('POST', '/login', { body: credentials('buyer') });
  assert.deepEqual((await request('GET', '/session', { cookie: login.cookie })).data.tickets, second.data.tickets);
  const other = await register('other-buyer');
  assert.deepEqual((await request('GET', '/session', { cookie: other })).data.tickets, []);
});

test('два зрителя не могут купить одно место, а возврат освобождает его для другой покупки', async () => {
  const route = '/tickets/witcher';
  const cookie = await register('seat-first');
  const other = await register('seat-second');
  const seat = { row: 3, number: 4 };
  const buy = (session, requestedSeat) => fetch(baseUrl + route, {
    method: 'POST',
    headers: { Cookie: session, 'X-Afisha-Request': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: randomUUID(), seat: requestedSeat }),
  });
  const before = (await request('GET', route + '/seats', { cookie })).data;
  assert.equal(before.rowCount * before.seatsPerRow, 48);
  assert.ok(!before.occupied.some((item) => item.row === seat.row && item.number === seat.number));

  const attempts = await Promise.all([buy(cookie, seat), buy(other, seat)]);
  assert.deepEqual(attempts.map((res) => res.status).sort(), [200, 409]);
  const responses = await Promise.all(attempts.map((res) => res.json()));
  const winner = attempts.findIndex((res) => res.ok);
  const [owner, loser] = winner === 0 ? [cookie, other] : [other, cookie];
  const ticket = responses[winner].tickets[0];
  assert.deepEqual(ticket.seat, seat);
  assert.deepEqual((await request('GET', '/session', { cookie: loser })).data.tickets, []);
  assert.ok((await request('GET', route + '/seats', { cookie: loser })).data.occupied
    .some((item) => item.row === seat.row && item.number === seat.number));

  await request('DELETE', '/tickets/' + ticket.number, { cookie: owner });
  const reissued = await buy(loser, seat);
  assert.equal(reissued.status, 200);
  assert.deepEqual((await reissued.json()).tickets[0].seat, seat);
});

test('для архивного, неизвестного концерта и некорректного ключа билет не создаётся', async () => {
  const cookie = await register('archive');
  const body = { requestId: randomUUID() };
  await request('POST', '/tickets/skrillex', { cookie, body, status: 409 });
  await request('POST', '/tickets/missing-event', { cookie, body, status: 404 });
  await request('POST', '/tickets/witcher', { cookie, body: { requestId: 'не UUID' }, status: 400 });
  await request('POST', '/tickets/witcher', { cookie, body, status: 400 });
  await request('POST', '/tickets/witcher', { cookie, body: { ...body, seat: { row: 7, number: 1 } }, status: 400 });
  assert.deepEqual((await request('GET', '/session', { cookie })).data.tickets, []);
});

test('голос дополняет десять исходных, изменение заменяет голос, ошибочные оценки не меняют рейтинг', async () => {
  const cookie = await register('voter');
  const rating = (result) => result.data.ratings.find((item) => item.eventId === 'witcher');
  const vote = (score, status = 200) => request('PUT', '/ratings/witcher', { cookie, body: { score }, status });
  const initial = { eventId: 'witcher', count: 10, average: 4.8, mine: null };
  assert.deepEqual(rating(await request('GET', '/session', { cookie })), initial);
  assert.deepEqual(rating(await vote(2)), { ...initial, count: 11, average: 4.5, mine: 2 });
  const changed = { ...initial, count: 11, average: 4.8, mine: 5 };
  assert.deepEqual(rating(await vote(5)), changed);
  for (const invalid of [0, 6, 2.5]) await vote(invalid, 400);
  assert.deepEqual(rating(await request('GET', '/session', { cookie })), changed);
  assert.deepEqual(rating(await request('GET', '/session')), { ...changed, mine: null });
});

test('имя меняется только у вошедшего пользователя и проходит проверку длины', async () => {
  await request('PATCH', '/account', { body: { name: 'Гость' }, status: 401 });
  const cookie = await register('rename');
  for (const name of ['   ', 'x'.repeat(31), 42]) await request('PATCH', '/account', { cookie, body: { name }, status: 400 });
  const { data } = await request('PATCH', '/account', { cookie, body: { name: '  Анна Мария  ' } });
  assert.deepEqual(data.user, { name: 'Анна Мария', role: 'viewer' });
  assert.deepEqual((await request('GET', '/session', { cookie })).data.user, { name: 'Анна Мария', role: 'viewer' });
});

test('билет возвращает только владелец и только до даты концерта', async () => {
  const cookie = await register('refund');
  const bought = await request('POST', '/tickets/witcher', {
    cookie, body: { requestId: randomUUID(), seat: { row: 2, number: 1 } },
  });
  const number = bought.data.tickets[0].number;
  const stranger = await register('refund-stranger');
  await request('DELETE', '/tickets/' + number, { status: 401 });
  await request('DELETE', '/tickets/' + number, { cookie: stranger, status: 404 });
  await request('DELETE', '/tickets/abc', { cookie, status: 400 });
  const { data } = await request('DELETE', '/tickets/' + number, { cookie });
  assert.deepEqual(data.tickets, []);
  await request('DELETE', '/tickets/' + number, { cookie, status: 404 });

  const { Id: accountId } = db.prepare('SELECT Id FROM Accounts WHERE Email=?').get('refund@example.org');
  const archived = db.prepare(`INSERT INTO Tickets (AccountId,ConcertId,RequestId,Title,EventDate,City,Place)
    VALUES (?,?,?,?,?,?,?) RETURNING Number`).get(accountId, 'skrillex', randomUUID(), 'Skrillex', '2000-05-13', 'Моррисон', 'Red Rocks');
  await request('DELETE', '/tickets/' + archived.Number, { cookie, status: 409 });
  assert.equal((await request('GET', '/session', { cookie })).data.tickets.length, 1);
});

test('удаление оценки возвращает рейтинг к исходным голосам', async () => {
  const cookie = await register('unvote');
  const rating = (result) => result.data.ratings.find((item) => item.eventId === 'nier');
  const before = rating(await request('GET', '/session', { cookie }));
  await request('PUT', '/ratings/nier', { cookie, body: { score: 1 } });
  await request('DELETE', '/ratings/nier', { status: 401 });
  await request('DELETE', '/ratings/missing-event', { cookie, status: 404 });
  assert.deepEqual(rating(await request('DELETE', '/ratings/nier', { cookie })), before);
  assert.deepEqual(rating(await request('DELETE', '/ratings/nier', { cookie })), before);
});

test('каждый запрос к API записывается в лог-файл', async () => {
  const { logFile } = await import('../../middleware/logger.js');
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

  const { logFile } = await import('../../middleware/logger.js');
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

test('номер возвращённого билета не выдаётся повторно', async () => {
  const cookie = await register('renumber');
  const buy = async () => (await request('POST', '/tickets/witcher', {
    cookie, body: { requestId: randomUUID(), seat: { row: 4, number: 1 } },
  })).data.tickets;
  const [first] = await buy();
  await request('DELETE', '/tickets/' + first.number, { cookie });
  const [second] = await buy();
  assert.ok(second.number > first.number, `после возврата №${first.number} новый билет получил №${second.number}`);
});

async function staffAccount(tag, role) {
  const { createAccount, grantAdministrator, setArtistAccess } = await import('../../db/accounts.js');
  const { beginSession } = await import('../../middleware/session.js');
  const { hashPassword } = await import('../../utils/passwords.js');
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

test('администратор ищет аккаунт и меняет роль артиста, а обычная регистрация всегда создаёт зрителя', async () => {
  await request('GET', '/admin/submissions', { status: 401 });
  const body = credentials('role-viewer');
  const viewer = await request('POST', '/accounts', { body: { ...body, role: 'admin' }, status: 201 });
  assert.equal(viewer.data.user.role, 'viewer');
  await request('GET', '/admin/submissions', { cookie: viewer.cookie, status: 403 });
  await request('GET', '/artist/events', { cookie: viewer.cookie, status: 403 });
  const admin = await staffAccount('role-admin', 'admin');
  const login = await request('POST', '/login', { body: credentials('role-admin') });
  assert.equal(login.data.user.role, 'admin');
  const renamed = await request('PATCH', '/account', { cookie: login.cookie, body: { name: 'Администратор' } });
  assert.equal(renamed.data.user.role, 'admin');
  const lookup = '/admin/accounts?q=' + encodeURIComponent(body.email.toUpperCase());
  const account = (await request('GET', lookup, { cookie: admin.cookie })).data;
  assert.equal(account.email, body.email);
  assert.equal(account.role, 'viewer');
  assert.equal(account.hash, undefined);
  await request('GET', '/admin/accounts', { cookie: admin.cookie, status: 400 });
  await request('GET', '/admin/accounts?q=missing@example.org', { cookie: admin.cookie, status: 404 });
  assert.deepEqual((await request('GET', '/admin/accounts?q=' + account.id, { cookie: admin.cookie })).data, account);
  const route = '/admin/accounts/' + account.id + '/role';
  const change = (role, cookie, status = 200) => request('PATCH', route, { body: { role }, cookie, status });
  await change('artist', viewer.cookie, 403);
  await change('admin', admin.cookie, 400);
  await request('PATCH', '/admin/accounts/999999999/role', {
    cookie: admin.cookie, body: { role: 'artist' }, status: 404,
  });
  await request('PATCH', '/admin/accounts/' + admin.id + '/role', {
    cookie: admin.cookie, body: { role: 'viewer' }, status: 403,
  });
  assert.equal((await change('artist', admin.cookie)).data.role, 'artist');
  assert.equal((await request('GET', '/session', { cookie: viewer.cookie })).data.user.role, 'artist');
  await request('GET', '/artist/events', { cookie: viewer.cookie });
  await request('GET', '/admin/submissions', { cookie: viewer.cookie, status: 403 });
  assert.equal((await change('viewer', admin.cookie)).data.role, 'viewer');
  await request('GET', '/artist/events', { cookie: viewer.cookie, status: 403 });
});

test('черновик доступен автору, опубликованные данные меняются после решения по актуальной версии', async () => {
  const { cookie: artist } = await staffAccount('submission-owner', 'artist');
  const { cookie: other } = await staffAccount('submission-other', 'artist');
  const { cookie: admin } = await staffAccount('submission-admin', 'admin');
  const { cookie: secondAdmin } = await staffAccount('submission-second-admin', 'admin');
  const { cookie: viewer } = await staffAccount('submission-viewer');
  const content = {
    title: 'Новый концерт', artist: 'Исполнитель', genre: 'modern', kind: 'Лайв', city: 'Париж',
    place: 'Площадка', date: '2099-12-10', time: '20:00', desc: 'Программа', cover: 'https://example.org/a.jpg',
    source: 'https://example.org/live',
  };
  const [{ data: draft }] = await Promise.all([
    request('POST', '/artist/events', { cookie: artist, body: { title: content.title }, status: 201 }),
    request('GET', '/artist/events', { cookie: other }),
  ]);
  const route = '/artist/events/' + draft.id;
  const decisionRoute = '/admin/submissions/' + draft.id + '/decision';
  const get = () => request('GET', route, { cookie: artist }).then(({ data }) => data);
  const catalog = () => request('GET', '/events').then(({ data }) => data.find((event) => event.id === draft.id));
  const save = (revision, content, status = 200, cookie = artist) => request('PATCH', route, {
    cookie, body: { revision, content }, status,
  }).then(({ data }) => data);
  const submit = (revision, status = 200) => request('POST', route + '/submit', {
    cookie: artist, body: { revision }, status,
  }).then(({ data }) => data);
  const decide = (revision, decision, comment, status = 200, cookie = admin) => request('POST', decisionRoute, {
    cookie, body: { revision, decision, comment }, status,
  }).then(({ data }) => data);
  assert.equal((await get()).content.title, content.title);
  await submit(draft.revision, 400);
  await request('GET', route, { cookie: other, status: 404 });
  await save(draft.revision, content, 404, other);
  assert.equal(await catalog(), undefined);
  const unsafe = await save(draft.revision, { ...content, cover: 'data:image/svg+xml,bad' });
  await submit(unsafe.revision, 400);
  const saved = await save(unsafe.revision, content);
  const pending = await submit(saved.revision);
  assert.equal(pending.status, 'pending');
  await save(pending.revision, content, 409);
  assert.equal((await request('GET', '/admin/submissions', { cookie: admin })).data[0].id, draft.id);
  await decide(pending.revision, 'returned', '   ', 400);
  await decide(pending.revision, 'published', '', 403, artist);
  await decide(pending.revision, 'returned', 'Уточните описание.');
  assert.equal((await get()).comment, 'Уточните описание.');
  assert.equal(await catalog(), undefined);
  const corrected = await save(pending.revision, { ...content, desc: 'Уточнённая программа' });
  const ready = await submit(corrected.revision);
  await decide(pending.revision, 'published', '', 409, secondAdmin);
  db.exec(`CREATE TRIGGER RejectPublication BEFORE INSERT ON EventDetails
    BEGIN SELECT RAISE(ABORT, 'test publication rollback'); END`);
  try {
    await decide(ready.revision, 'published', '', 500);
    assert.equal((await get()).status, 'pending');
    assert.equal(await catalog(), undefined);
  } finally {
    db.exec('DROP TRIGGER RejectPublication');
  }
  await decide(ready.revision, 'published', '');
  const conflict = await decide(ready.revision, 'returned', 'Старая вкладка', 409, secondAdmin);
  assert.deepEqual(conflict.current, { revision: ready.revision, status: 'published' });
  assert.equal((await catalog()).desc, 'Уточнённая программа');
  await request('POST', '/tickets/' + draft.id, {
    cookie: viewer, body: { requestId: randomUUID(), seat: { row: 1, number: 1 } },
  });
  const revised = await save(ready.revision, { ...content, title: 'Обновлённое название' });
  assert.equal(revised.comment, null);
  const update = await submit(revised.revision);
  assert.equal((await catalog()).title, content.title);
  await decide(update.revision, 'published', '');
  assert.equal((await catalog()).title, 'Обновлённое название');
  assert.equal((await request('GET', '/session', { cookie: viewer })).data.tickets[0].title, 'Обновлённое название');
  const past = (await request('GET', '/admin/submissions?status=reviewed', { cookie: admin })).data
    .filter((entry) => entry.id === draft.id);
  assert.equal(past.length, 3);
  assert.equal(past.find((entry) => entry.revision === ready.revision).content.title, content.title);
});

test('ошибка в теле HTTP-запроса и конфликт версий оставляют черновик без изменений', async () => {
  const { cookie } = await staffAccount('submission-stale', 'artist');
  await request('POST', '/artist/events', { cookie, body: { title: 'а'.repeat(161) }, status: 400 });
  assert.deepEqual((await request('GET', '/artist/events', { cookie })).data, []);
  const { data: draft } = await request('POST', '/artist/events', { cookie, body: { title: 'Черновик' }, status: 201 });
  const route = '/artist/events/' + draft.id;
  const { data: saved } = await request('PATCH', route, {
    cookie, body: { revision: draft.revision, content: { title: 'Сохранённая версия' } },
  });
  await request('PATCH', route, { cookie, body: { revision: saved.revision, content: [] }, status: 400 });
  await request('PATCH', route, { cookie, body: { revision: '1', content: { title: 'Строковая версия' } }, status: 400 });
  await request('POST', route + '/submit', { cookie, body: {}, status: 400 });
  await request('PATCH', route, {
    cookie, body: { revision: draft.revision, content: { title: 'Старая вкладка' } }, status: 409,
  });
  await request('POST', route + '/submit', { cookie, body: { revision: draft.revision }, status: 409 });
  assert.deepEqual((await request('GET', route, { cookie })).data, saved);
});

test('после отзыва роли прежняя сессия артиста не может записать свой черновик', async () => {
  const { cookie, id } = await staffAccount('submission-revoked', 'artist');
  const { cookie: admin } = await staffAccount('submission-revocation-admin', 'admin');
  const { data: draft } = await request('POST', '/artist/events', { cookie, body: { title: 'Черновик' }, status: 201 });
  const route = '/artist/events/' + draft.id;
  const changeAccess = (role) => request('PATCH', '/admin/accounts/' + id + '/role', { cookie: admin, body: { role } });
  await changeAccess('viewer');
  await request('PATCH', route, {
    cookie, body: { revision: draft.revision, content: { title: 'Попытка правки' } }, status: 403,
  });
  await request('POST', route + '/submit', { cookie, body: { revision: draft.revision }, status: 403 });
  await changeAccess('artist');
  assert.deepEqual((await request('GET', route, { cookie })).data, draft);
});

test('закладки принадлежат аккаунту и сохраняются при повторной загрузке каталога', async () => {
  const { cookie } = await staffAccount('bookmark-owner');
  const { cookie: other } = await staffAccount('bookmark-other');
  const route = '/bookmarks/witcher';
  const saved = (cookie) => request('GET', '/session', { cookie }).then(({ data }) => data.savedConcerts);
  await request('PUT', route, { status: 401 });
  await request('PUT', '/bookmarks/missing-event', { cookie, status: 404 });
  await request('PUT', route, { cookie });
  await request('PUT', route, { cookie });

  assert.deepEqual((await saved(cookie)).map((event) => [event.id, event.title]), [
    ['witcher', 'The Witcher in Concert'],
  ]);
  assert.deepEqual(await saved(other), []);
  await request('DELETE', route, { cookie: other });
  const { initializeDatabase } = await import('../../db/seed.js');
  initializeDatabase();
  assert.deepEqual((await saved(cookie)).map((event) => event.id), ['witcher']);
  await request('DELETE', route, { cookie });
  await request('DELETE', route, { cookie });
  assert.deepEqual(await saved(cookie), []);
});
