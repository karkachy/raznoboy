import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { baseUrl, db, request, credentials, register, setupApi } from './fixture.js';

setupApi((database) => {
  const setDate = database.prepare('UPDATE EventDetails SET date=? WHERE Id=?');
  assert.equal(setDate.run('2999-11-20', 'witcher').changes, 1);
  assert.equal(setDate.run('2000-05-13', 'skrillex').changes, 1);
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
  const pdfPath = '/tickets/' + ticket.number + '/pdf';
  await request('GET', pdfPath, { status: 401 });
  await request('GET', pdfPath, { cookie: other, status: 404 });
  const pdf = await fetch(baseUrl + pdfPath, { headers: { Cookie: login.cookie } });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('Content-Type'), /^application\/pdf/);
  assert.equal(pdf.headers.get('Content-Disposition')?.replaceAll('"', ''),
    'attachment; filename=RZ-' + String(ticket.number).padStart(6, '0') + '.pdf');
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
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
