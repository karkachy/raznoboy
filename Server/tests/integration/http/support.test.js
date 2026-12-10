import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request, register, staffAccount, setupApi } from './fixture.js';

setupApi();

test('поддержка видит очередь после выдачи роли и теряет доступ сразу после снятия', async () => {
  const admin = await staffAccount('support-admin', 'admin');
  const owner = await register('support-owner');
  const worker = await register('support-worker');
  const mine = '/support/mine';
  const queue = '/support/queue';
  const account = (await request('GET', '/admin/accounts?q=support-worker%40example.org', { cookie: admin.cookie })).data;
  const roleRoute = '/admin/accounts/' + account.id + '/role';
  const setRole = (role, status = 200) =>
    request('PATCH', roleRoute, { cookie: admin.cookie, body: { role }, status });

  await request('GET', mine, { status: 401 });
  await request('POST', mine, { cookie: owner, body: { subject: '   ', body: 'Текст' }, status: 400 });
  const { data: { id } } = await request('POST', mine, {
    cookie: owner, body: { subject: 'Билет', body: 'Где найти билет?' }, status: 201,
  });
  await request('GET', mine + '/' + id, { cookie: worker, status: 404 });
  await request('POST', mine + '/' + id + '/replies', {
    cookie: worker, body: { body: 'Чужое сообщение' }, status: 404,
  });
  await request('GET', queue, { cookie: worker, status: 403 });
  await request('POST', queue + '/' + id + '/close', { cookie: owner, status: 403 });
  await setRole('artist');
  await setRole('support', 409);
  await setRole('viewer');
  assert.equal((await setRole('support')).data.role, 'support');
  await request('GET', '/artist/events', { cookie: worker, status: 403 });
  await request('GET', '/admin/submissions', { cookie: worker, status: 403 });
  await request('PATCH', roleRoute, { cookie: worker, body: { role: 'viewer' }, status: 403 });
  assert.ok((await request('GET', queue, { cookie: worker })).data.some((item) => item.id === id));
  await request('POST', queue + '/' + id + '/replies', {
    cookie: worker, body: { body: 'В профиле, в разделе «Мои билеты».' }, status: 201,
  });
  const { data: thread } = await request('GET', mine + '/' + id, { cookie: owner });
  assert.deepEqual(thread.replies.map(({ body, staff }) => ({ body, staff })), [
    { body: 'В профиле, в разделе «Мои билеты».', staff: 1 },
  ]);
  await setRole('viewer');
  await request('GET', queue + '/' + id, { cookie: worker, status: 403 });
  const result = await request('POST', queue + '/' + id + '/close', { cookie: admin.cookie });
  assert.equal(result.data.closed, 1);
  assert.ok((await request('GET', mine + '?closed=true', { cookie: owner })).data.some((item) => item.id === id));
  await request('POST', mine + '/' + id + '/replies', {
    cookie: owner, body: { body: 'Уточнение' }, status: 409,
  });
});
