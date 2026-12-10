import { afterEach, expect, it, vi } from 'vitest';
import { api, API_URL, ApiError } from '../../src/api';

afterEach(() => vi.unstubAllGlobals());

it('передаёт один POST с идентификатором оформления и cookie на адрес сервера', async () => {
  const snapshot = { user: { name: 'Аня' }, tickets: [], ratings: [] };
  const fetch = vi.fn().mockResolvedValue(Response.json(snapshot));
  vi.stubGlobal('fetch', fetch);
  const requestId = crypto.randomUUID();
  const seat = { row: 1, number: 4 };
  expect(await api.buy('witcher', requestId, seat)).toEqual(snapshot);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('http://localhost:5198/api/tickets/witcher', expect.objectContaining({
    method: 'POST', credentials: 'include', body: JSON.stringify({ requestId, seat }),
    headers: expect.objectContaining({ 'X-Afisha-Request': '1', 'Content-Type': 'application/json' }),
  }));
});

it('сохраняет статус и сообщение сервера при отказе во входе', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Неверная почта или пароль.' }, { status: 401 })));
  const login = api.login({ email: 'anna@example.org', password: 'incorrect' });
  await expect(login).rejects.toBeInstanceOf(ApiError);
  await expect(login).rejects.toMatchObject({ status: 401, message: 'Неверная почта или пароль.' });
});

it('возвращает понятное сообщение при потере связи с сервером', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(api.session()).rejects.toThrow('Нет связи с сервером');
});

it('возврат билета и удаление оценки отправляют DELETE без тела, имя — PATCH', async () => {
  const snapshot = { user: { name: 'Аня' }, tickets: [], ratings: [] };
  const fetch = vi.fn().mockImplementation(async () => Response.json(snapshot));
  vi.stubGlobal('fetch', fetch);
  await api.returnTicket(42);
  await api.unrate('nier');
  await api.rename('Анна');
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[0]).toEqual([API_URL + '/tickets/42', expect.objectContaining({ method: 'DELETE', body: undefined })]);
  expect(fetch.mock.calls[1]).toEqual([API_URL + '/ratings/nier', expect.objectContaining({ method: 'DELETE' })]);
  expect(fetch.mock.calls[2]).toEqual([API_URL + '/account', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ name: 'Анна' }),
    headers: expect.objectContaining({ 'X-Afisha-Request': '1' }),
  })]);
});

it('показывает код ответа, если сервер прислал не JSON или ошибку без текста', async () => {
  const html = () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => html()));
  await expect(api.events()).rejects.toMatchObject({ status: 502, message: 'Не удалось выполнить запрос (код 502).' });

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 400 })));
  await expect(api.events()).rejects.toMatchObject({ status: 400, message: 'Не удалось выполнить запрос (код 400).' });

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('ok', { status: 200 })));
  await expect(api.events()).rejects.toMatchObject({ status: 200, message: 'Сервер прислал непонятный ответ.' });
});

function mockJson(payload, status = 200) {
  const fetch = vi.fn().mockResolvedValue(Response.json(payload, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it('регистрация передаёт имя, почту и пароль и возвращает созданную сессию', async () => {
  const fields = { name: 'Аня', email: 'anya@example.org', password: 'test-password' };
  const session = { user: { name: 'Аня' }, ratings: [], tickets: [] };
  const fetch = mockJson(session, 201);

  await expect(api.register(fields)).resolves.toEqual(session);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/accounts', {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-Afisha-Request': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
});

it('выход отправляет cookie и возвращает состояние гостя', async () => {
  const session = { user: null, ratings: [], tickets: [] };
  const fetch = mockJson(session);

  await expect(api.logout()).resolves.toEqual(session);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/logout', expect.objectContaining({
    method: 'POST', credentials: 'include', body: '{}',
    headers: expect.objectContaining({ 'X-Afisha-Request': '1' }),
  }));
});

it('получение схемы зала сохраняет размеры и занятые места из ответа', async () => {
  const hall = { rowCount: 6, seatsPerRow: 8, occupied: [{ row: 2, number: 4 }] };
  const fetch = mockJson(hall);

  await expect(api.seats('live/set')).resolves.toEqual(hall);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/tickets/live%2Fset/seats', {
    method: 'GET', credentials: 'include', headers: { Accept: 'application/json' }, body: undefined,
  });
});

it('сохранение оценки отправляет выбранный балл и возвращает пересчитанный рейтинг', async () => {
  const session = { user: { name: 'Аня' }, ratings: [{ eventId: 'live/set', mine: 2, count: 11, average: 4.5 }], tickets: [] };
  const fetch = mockJson(session);

  await expect(api.rate('live/set', 2)).resolves.toEqual(session);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/ratings/live%2Fset', expect.objectContaining({
    method: 'PUT', credentials: 'include', body: '{"score":2}',
  }));
});

it('чтение отзывов возвращает текст, звёзды и признак владельца', async () => {
  const reviews = [{ id: 1, author: 'Аня', body: 'Живой звук', score: 4, mine: true, updatedAt: 1_790_000_000_000 }];
  const fetch = mockJson(reviews);

  await expect(api.reviews('live/set')).resolves.toEqual(reviews);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/reviews/live%2Fset', {
    method: 'GET', credentials: 'include', headers: { Accept: 'application/json' }, body: undefined,
  });
});

it('сохранение отзыва передаёт текст с переносом строки и оценку одним запросом', async () => {
  const body = 'Хороший зал.\nПонравился звук.';
  const reviews = [{ id: 2, body, score: 5 }];
  const fetch = mockJson(reviews);

  await expect(api.saveReview('witcher', body, 5)).resolves.toEqual(reviews);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/reviews/witcher', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ body, score: 5 }),
  }));
});

it('удаление отзыва отправляет DELETE без текста и возвращает обновлённый список', async () => {
  const fetch = mockJson([]);

  await expect(api.deleteReview('witcher')).resolves.toEqual([]);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(API_URL + '/reviews/witcher', expect.objectContaining({
    method: 'DELETE', credentials: 'include', body: undefined,
  }));
});
