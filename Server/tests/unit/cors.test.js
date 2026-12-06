import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientOrigin } from '../../config.js';
import { allowClient } from '../../middleware/cors.js';

function runCors(t, { origin, method }) {
  const headers = new Map();
  const response = {
    vary: t.mock.fn(),
    set: (name, value) => headers.set(name, value),
    sendStatus: t.mock.fn(),
  };
  const next = t.mock.fn();
  allowClient({ method, get: (name) => name.toLowerCase() === 'origin' ? origin : undefined }, response, next);
  return { headers, response, next };
}

test('обычный запрос от веб-клиента получает CORS с разрешением cookie', (t) => {
  const { headers, response, next } = runCors(t, { method: 'GET', origin: clientOrigin });
  assert.deepEqual(response.vary.mock.calls[0].arguments, ['Origin']);
  assert.equal(headers.get('Access-Control-Allow-Origin'), clientOrigin);
  assert.equal(headers.get('Access-Control-Allow-Credentials'), 'true');
  assert.equal(response.sendStatus.mock.callCount(), 0);
  assert.equal(next.mock.callCount(), 1);
});

test('предварительный OPTIONS завершается кодом 204 с методами и заголовками', (t) => {
  const { headers, response, next } = runCors(t, { method: 'OPTIONS', origin: clientOrigin });
  assert.match(headers.get('Access-Control-Allow-Methods'), /POST.*PUT.*DELETE/);
  assert.equal(headers.get('Access-Control-Allow-Headers'), 'Content-Type, X-Afisha-Request');
  assert.equal(headers.get('Access-Control-Max-Age'), '600');
  assert.deepEqual(response.sendStatus.mock.calls[0].arguments, [204]);
  assert.equal(next.mock.callCount(), 0);
});

test('запросы без origin и с другого сайта идут дальше без CORS-разрешения', (t) => {
  for (const origin of [undefined, 'https://outside.example.org']) {
    const { headers, response, next } = runCors(t, { method: 'GET', origin });
    assert.deepEqual(response.vary.mock.calls[0].arguments, ['Origin']);
    assert.equal(headers.size, 0);
    assert.equal(next.mock.callCount(), 1);
  }
});
