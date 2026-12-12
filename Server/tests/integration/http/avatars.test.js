import assert from 'node:assert/strict';
import { test } from 'node:test';
import jpeg from 'jpeg-js';
import { baseUrl, register, request, setupApi } from './fixture.js';

setupApi();

test('аватар хранится у автора и обновляется в уже опубликованном отзыве', async () => {
  const cookie = await register('avatar-author');
  const route = '/account/avatar';
  const review = '/reviews/witcher';
  const image = jpeg.encode({ width: 160, height: 160, data: Buffer.alloc(160 * 160 * 4, 255) }).data;
  const upload = (body, session) => fetch(baseUrl + route, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg', 'X-Afisha-Request': '1', ...(session && { Cookie: session }) },
    body,
  });
  assert.equal((await upload(image)).status, 401);
  assert.equal((await upload(Buffer.from('not a jpeg'), cookie)).status, 400);
  await request('PUT', review, { cookie, body: { body: 'Отличный концерт', score: 5 } });

  const first = await upload(image, cookie);
  assert.equal(first.status, 200);
  const { user: { avatar } } = await first.json();
  const file = await fetch(baseUrl + '/avatars/' + avatar);
  assert.equal(file.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(jpeg.decode(Buffer.from(await file.arrayBuffer())).width, 160);
  assert.equal((await request('GET', review)).data[0].avatar, avatar);

  const second = await upload(image, cookie);
  const { user: { avatar: replacement } } = await second.json();
  assert.notEqual(replacement, avatar);
  assert.equal((await fetch(baseUrl + '/avatars/' + avatar)).status, 404);
  assert.equal((await request('GET', review)).data[0].avatar, replacement);
  await request('DELETE', route, { cookie });
  assert.equal((await request('GET', review)).data[0].avatar, undefined);
  assert.equal((await fetch(baseUrl + '/avatars/' + replacement)).status, 404);
});
