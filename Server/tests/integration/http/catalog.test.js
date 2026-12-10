import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { db, request, staffAccount, setupApi } from './fixture.js';

setupApi();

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
      const asset = new URL('../../../../client/public' + photo.src, import.meta.url);
      assert.ok(readFileSync(asset).length > 0);
    }
  }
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
  const { initializeDatabase } = await import('../../../db/seed.js');
  initializeDatabase();
  assert.deepEqual((await saved(cookie)).map((event) => event.id), ['witcher']);
  await request('DELETE', route, { cookie });
  await request('DELETE', route, { cookie });
  assert.deepEqual(await saved(cookie), []);
});
