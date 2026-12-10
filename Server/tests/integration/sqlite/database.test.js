import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let directory, db, accounts, viewer, reviews, event;

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'raznoboy-db-test-'));
  process.env.AFISHA_DATA_DIR = directory;
  ({ db } = await import('../../../db/connection.js'));
  const { initializeDatabase } = await import('../../../db/seed.js');
  initializeDatabase();
  accounts = await import('../../../db/accounts.js');
  viewer = await import('../../../db/viewer.js');
  reviews = await import('../../../db/reviews.js');
  const { findEvent } = await import('../../../db/events.js');
  event = findEvent('witcher');
  assert.ok(event);
});

after(async () => {
  db?.close();
  if (directory && path.dirname(path.resolve(directory)) === path.resolve(tmpdir()) &&
      path.basename(directory).startsWith('raznoboy-db-test-')) {
    await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

function account(name) {
  return accounts.createAccount(name, name + '@example.org', 'test-hash');
}

test('повторная почта сохраняет исходный хеш, смена имени обновляет аккаунт по его ID', () => {
  const user = account('Ирина');
  assert.equal(accounts.createAccount('Другое имя', 'Ирина@example.org', 'other-hash'), undefined);
  assert.equal(accounts.renameAccount(user.id, 'Ира').name, 'Ира');
  assert.deepEqual({ ...accounts.accountByEmail('Ирина@example.org') }, {
    id: user.id, name: 'Ира', hash: 'test-hash', role: 'viewer',
  });
});

test('ошибка записи места откатывает запись билета и позволяет повторить оформление', () => {
  const buyer = account('Анна');
  const key = 'rollback-seat';
  assert.throws(() => viewer.issueTicket(event, buyer.id, key, { row: 0, number: 2 }), /CHECK constraint/);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM Tickets WHERE RequestId=?').get(key).count, 0);

  const seat = { row: 1, number: 2 };
  assert.equal(viewer.issueTicket(event, buyer.id, key, seat), true);
  const { tickets } = viewer.snapshot(buyer);
  assert.equal(tickets.length, 1);
  assert.deepEqual(tickets[0].seat, seat);
});

test('билет из другого аккаунта сохраняется, а удаление владельцем освобождает кресло в SQLite', () => {
  const owner = account('Маша');
  const guest = account('Вера');
  const seat = { row: 2, number: 3 };
  assert.equal(viewer.issueTicket(event, owner.id, 'cascade-seat', seat), true);
  const [{ number }] = viewer.snapshot(owner).tickets;
  viewer.deleteTicket(number, guest.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM TicketSeats WHERE TicketNumber=?').get(number).count, 1);

  viewer.deleteTicket(number, owner.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM TicketSeats WHERE TicketNumber=?').get(number).count, 0);
  assert.equal(viewer.issueTicket(event, guest.id, 'reissued-seat', seat), true);
});

test('ошибка записи оценки откатывает редактирование отзыва вместе с оценкой', () => {
  const author = account('Оля');
  reviews.saveReview(event.id, author.id, 'Первый текст', 4);
  const [before] = reviews.listReviews(event.id, author.id);
  assert.equal(before.mine, true);
  assert.throws(() => reviews.saveReview(event.id, author.id, 'Второй текст', 6), /CHECK constraint/);
  const [afterFailure] = reviews.listReviews(event.id, author.id);
  assert.deepEqual(afterFailure, before);

  reviews.saveReview(event.id, author.id, 'Второй текст', 5);
  const [updated] = reviews.listReviews(event.id, null);
  assert.deepEqual({ id: updated.id, body: updated.body, score: updated.score, mine: updated.mine }, {
    id: before.id, body: 'Второй текст', score: 5, mine: false,
  });
});
