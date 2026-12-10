import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db, request, staffAccount, setupApi } from './fixture.js';

setupApi();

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
