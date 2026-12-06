import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../../utils/passwords.js';

test('новые пароли получают разные соли и проверяются по сохранённому хешу', async () => {
  const password = 'new-account-test-password';
  const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.match(first, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.notEqual(first.split(':')[1], second.split(':')[1]);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
});

test('аккаунт из версии на ASP.NET Identity сохраняет возможность входа', async () => {
  const password = 'legacy-test-password';
  const salt = Buffer.alloc(16, 42);
  const rounds = 1000;
  const header = Buffer.alloc(13);
  header[0] = 1;
  header.writeUInt32BE(1, 1); // PBKDF2-HMAC-SHA256 в формате Identity V3.
  header.writeUInt32BE(rounds, 5);
  header.writeUInt32BE(salt.length, 9);
  const hash = pbkdf2Sync(password, salt, rounds, 32, 'sha256');
  const stored = Buffer.concat([header, salt, hash]).toString('base64');
  assert.equal(await verifyPassword(password, stored), true);
  assert.equal(await verifyPassword('wrong-password', stored), false);
});

test('повреждённый хеш старого формата отклоняется без исключения', async () => {
  assert.equal(await verifyPassword('test-password', ''), false);
  const bytes = Buffer.alloc(61);
  bytes[0] = 1;
  bytes.writeUInt32BE(99, 1);
  bytes.writeUInt32BE(1000, 5);
  bytes.writeUInt32BE(16, 9);
  assert.equal(await verifyPassword('test-password', bytes.toString('base64')), false);
});

test('повреждённая запись scrypt отклоняется без исключения', async () => {
  const password = 'test-password';
  const valid = await hashPassword(password);
  const [, salt, hash] = valid.split(':');
  for (const stored of ['scrypt:', `scrypt:${salt}`, `scrypt:${salt}:${hash.slice(0, -1)}`, valid + ':лишнее']) {
    assert.equal(await verifyPassword(password, stored), false);
  }
});
