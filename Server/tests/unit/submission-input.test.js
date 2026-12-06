import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decisionInput, draftInput, submissionError } from '../../utils/submission-input.js';

const concert = {
  title: 'Концерт', artist: 'Артист', genre: 'modern', kind: 'Лайв', city: 'Париж', place: 'Зал',
  date: '2096-02-29', time: '20:00', desc: 'Программа', cover: 'https://example.org/a.jpg',
  source: 'https://example.org/live',
};

test('черновик допускает пустые поля, обрезает пробелы и игнорирует служебные поля', () => {
  const draft = draftInput({ title: '   Концерт   ', status: 'published', ownerId: 99 });
  assert.equal(draft.title, 'Концерт');
  assert.equal(draft.desc, '');
  assert.equal(draft.status, undefined);
  assert.equal(draft.ownerId, undefined);
  assert.match(submissionError(draft), /Заполните все поля/);
});

test('слишком длинный текст, управляющий нуль и неверные типы отклоняются при записи черновика', () => {
  assert.equal(draftInput({ desc: 'а'.repeat(2501) }), null);
  assert.equal(draftInput({ name: 'Артист', title: 'нуль\0' }), null);
  assert.equal(draftInput({ title: 10 }), null);
  assert.equal(draftInput([]), null);
});

test('при отправке проверяются календарная дата, время и направление', () => {
  assert.equal(submissionError(concert), '');
  assert.match(submissionError({ ...concert, date: '2099-02-29' }), /дату/);
  assert.match(submissionError({ ...concert, time: '24:00' }), /время/);
  assert.match(submissionError({ ...concert, genre: 'all' }), /направление/);
});

test('при отправке допустимы только абсолютные HTTPS-ссылки без логина и пароля', () => {
  for (const cover of ['http://example.org/a.jpg', 'https:example.org', 'https://user:pass@example.org',
    'javascript:void(0)', '/cover.jpg']) {
    assert.match(submissionError({ ...concert, cover }), /HTTPS/);
  }
});

test('возврат требует замечания, публикация требует целого номера версии', () => {
  assert.equal(decisionInput({ revision: 1, decision: 'returned', comment: '  ' }), null);
  assert.equal(decisionInput({ revision: 1.5, decision: 'published' }), null);
  assert.equal(decisionInput({ revision: '1', decision: 'published' }), null);
  assert.equal(decisionInput({ revision: 1, decision: 'draft' }), null);
  assert.deepEqual(decisionInput({ revision: 2, decision: 'returned', comment: ' Проверьте дату ' }),
    { revision: 2, decision: 'returned', comment: 'Проверьте дату' });
});
