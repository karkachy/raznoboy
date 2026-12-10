import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { baseUrl, db, request, credentials, register, staffAccount, setupApi } from './fixture.js';

setupApi();

test('JWT-сессия требует подпись и запись на сервере, старые сессии доживают до своего срока', async () => {
  const body = credentials('jwt');
  const response = await fetch(baseUrl + '/accounts', {
    method: 'POST',
    headers: { 'X-Afisha-Request': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 201);
  const header = response.headers.getSetCookie().at(-1);
  assert.match(header, /; HttpOnly/i);
  assert.match(header, /; SameSite=Strict/i);
  const cookie = header.split(';')[0];
  const token = cookie.slice(cookie.indexOf('=') + 1);
  const [jwtHeader, payload, signature] = token.split('.');
  const { jti, sub, exp } = jwt.decode(token);
  assert.ok(exp > Date.now() / 1000);
  const readUser = async (credential) =>
    (await request('GET', '/session', { cookie: 'Raznoboy.NodeSession=' + credential })).data.user;
  assert.equal((await readUser(token)).name, body.name);
  assert.equal(await readUser(jti), null);
  const changedSignature = (signature[0] === 'a' ? 'b' : 'a') + signature.slice(1);
  assert.equal(await readUser([jwtHeader, payload, changedSignature].join('.')), null);

  const { SigningKey } = db.prepare('SELECT SigningKey FROM SessionSigningKey WHERE Id=1').get();
  const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, Buffer.from(SigningKey), {
    algorithm: 'HS256', issuer: 'raznoboy', subject: sub, jwtid: jti,
  });
  assert.equal(await readUser(expired), null);

  const legacy = randomBytes(32).toString('hex');
  const legacyHash = createHash('sha256').update(legacy).digest('hex');
  db.prepare('INSERT INTO Sessions VALUES (?, ?, ?)').run(legacyHash, Number(sub), Date.now() + 60000);
  assert.equal((await readUser(legacy)).name, body.name);
  await request('POST', '/logout', { cookie });
  assert.equal(await readUser(token), null);
  assert.equal((await readUser(legacy)).name, body.name);
  await request('POST', '/logout', { cookie: 'Raznoboy.NodeSession=' + legacy });
  assert.equal(await readUser(legacy), null);
});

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

test('отклоняет неполные данные и даёт зарегистрироваться с исправленными', async () => {
  const body = credentials('validation');
  for (const fields of [{ name: ' ' }, { email: 'wrong-email' }, { password: 'short' }]) {
    await request('POST', '/accounts', { body: { ...body, ...fields }, status: 400 });
  }
  await request('POST', '/login', { body: { email: body.email }, status: 400 });
  const cookie = await register('validation');
  assert.deepEqual((await request('GET', '/session', { cookie })).data.user, { name: body.name, role: 'viewer' });
});

test('имя меняется только у вошедшего пользователя и проходит проверку длины', async () => {
  await request('PATCH', '/account', { body: { name: 'Гость' }, status: 401 });
  const cookie = await register('rename');
  for (const name of ['   ', 'x'.repeat(31), 42]) await request('PATCH', '/account', { cookie, body: { name }, status: 400 });
  const { data } = await request('PATCH', '/account', { cookie, body: { name: '  Анна Мария  ' } });
  assert.deepEqual(data.user, { name: 'Анна Мария', role: 'viewer' });
  assert.deepEqual((await request('GET', '/session', { cookie })).data.user, { name: 'Анна Мария', role: 'viewer' });
});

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
