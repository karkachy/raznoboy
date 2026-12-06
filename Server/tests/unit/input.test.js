import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accountName, hall, isHallSeat, isRatingScore, loginInput,
  registrationInput, reviewBody, ticketRequestId,
} from '../../utils/input.js';

const account = { name: 'Анна', email: 'anna@example.org', password: 'password-123' };

test('имя очищается по краям, сохраняя пробелы между словами', () => {
  assert.equal(accountName('  Анна Мария  '), 'Анна Мария');
});

test('пустое имя и значение другого типа отклоняются', () => {
  for (const value of [undefined, null, 123, [], '', '   ']) {
    assert.equal(accountName(value), null);
  }
});

test('ограничение имени применяется после удаления пробелов', () => {
  const name = 'Я'.repeat(30);
  assert.equal(accountName(' ' + name + ' '), name);
  assert.equal(accountName(name + 'Я'), null);
});

test('при регистрации нормализуются имя и почта, включая регистр адреса', () => {
  const input = { name: ' Анна ', email: ' ANNA@EXAMPLE.ORG ', password: ' пароль с пробелами ' };
  assert.deepEqual(registrationInput(input), {
    name: 'Анна', email: 'anna@example.org', password: input.password,
  });
});

test('регистрация требует корректную почту и заполненное имя', () => {
  for (const email of ['без-адреса', 'anna @example.org', 'a@@example.org', 'a@localhost', null]) {
    assert.equal(registrationInput({ ...account, email }), null);
  }
  assert.equal(registrationInput({ ...account, name: ' ' }), null);
  assert.equal(registrationInput(undefined), null);
});

test('регистрация принимает почту длиной 254 символа после очистки краёв', () => {
  const email = 'a'.repeat(242) + '@example.org';
  assert.equal(registrationInput({ ...account, email: ' ' + email + ' ' }).email, email);
  assert.equal(registrationInput({ ...account, email: 'a' + email }), null);
});

test('минимальная длина пароля при регистрации составляет восемь символов', () => {
  assert.equal(registrationInput({ ...account, password: '1234567' }), null);
  assert.equal(registrationInput({ ...account, password: '12345678' }).password, '12345678');
});

test('максимальная длина пароля при регистрации составляет 128 символов', () => {
  const password = 'a'.repeat(128);
  assert.equal(registrationInput({ ...account, password }).password, password);
  assert.equal(registrationInput({ ...account, password: password + 'a' }), null);
});

test('вход нормализует адрес и передаёт существующий короткий пароль без изменений', () => {
  assert.deepEqual(loginInput({ email: ' ANNA@EXAMPLE.ORG ', password: ' old ' }), {
    email: 'anna@example.org', password: ' old ',
  });
});

test('поле пароля для входа обязательно и ограничено 128 символами', () => {
  assert.equal(loginInput(null), null);
  for (const password of ['', 12345678, 'x'.repeat(129)]) {
    assert.equal(loginInput({ email: account.email, password }), null);
  }
  assert.equal(loginInput({ email: 7, password: account.password }), null);
});

test('оценкой может быть каждое из пяти целых чисел шкалы', () => {
  for (const score of [1, 2, 3, 4, 5]) assert.equal(isRatingScore(score), true);
});

test('оценки за нижней и верхней границами отклоняются', () => {
  for (const score of [-1, 0, 6]) assert.equal(isRatingScore(score), false);
});

test('дробная оценка и значение, которое потребовало бы преобразования типа, отклоняются', () => {
  for (const score of [4.8, NaN, Infinity, '5', true, null, undefined]) {
    assert.equal(isRatingScore(score), false);
  }
});

test('отзыв очищается по краям и сохраняет переносы строк внутри', () => {
  assert.equal(reviewBody('  Сильное выступление.\nОсобенно струнные.  '), 'Сильное выступление.\nОсобенно струнные.');
});

test('отзыв пустой, нестроковый или с нулевым символом отклоняется', () => {
  for (const body of ['', ' \n ', { text: 'Отзыв' }, null, 'Текст\0внутри']) {
    assert.equal(reviewBody(body), null);
  }
});

test('граница длины отзыва проверяется после очистки краёв', () => {
  const text = 'я'.repeat(1000);
  assert.equal(reviewBody(' ' + text + ' '), text);
  assert.equal(reviewBody(text + 'я'), null);
});

test('схема зала разрешает первое и последнее места', () => {
  assert.equal(isHallSeat({ row: 1, number: 1 }), true);
  assert.equal(isHallSeat({ row: hall.rowCount, number: hall.seatsPerRow }), true);
});

test('ряд и место одновременно должны находиться в границах зала', () => {
  for (const seat of [
    { row: 0, number: 1 },
    { row: hall.rowCount + 1, number: 1 },
    { row: 1, number: 0 },
    { row: 1, number: hall.seatsPerRow + 1 },
  ]) assert.equal(isHallSeat(seat), false);
});

test('дробные координаты, строки и неполный объект места отклоняются', () => {
  for (const seat of [null, {}, { row: 1 }, { row: '1', number: 2 }, { row: 1, number: 2.5 }]) {
    assert.equal(isHallSeat(seat), false);
  }
});

const requestId = '2aaddce2-0784-4ef4-904f-04b89f22eed0';

test('формы UUID с разным регистром дают один ключ повторного оформления', () => {
  assert.equal(ticketRequestId(requestId), requestId);
  assert.equal(ticketRequestId(requestId.toUpperCase()), requestId);
});

test('ключ оформления требует полного UUID с дефисами', () => {
  for (const value of [null, 123, requestId.replaceAll('-', ''), requestId.slice(1), requestId.replace('2', 'z')]) {
    assert.equal(ticketRequestId(value), null);
  }
});

test('пробелы и переносы строк не становятся частью ключа оформления', () => {
  assert.equal(ticketRequestId(' ' + requestId), null);
  assert.equal(ticketRequestId(requestId + '\n'), null);
});
