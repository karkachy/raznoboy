import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request, register, setupApi } from './fixture.js';

setupApi();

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
