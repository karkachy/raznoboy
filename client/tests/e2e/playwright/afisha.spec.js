import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { apiOrigin, clientOrigin } from '../../../playwright.config.js';

const tempRoot = path.resolve(tmpdir());
let directory, server, db;

test.beforeAll(async () => {
  directory = await mkdtemp(path.join(tempRoot, 'raznoboy-browser-'));
  process.env.AFISHA_DATA_DIR = directory;
  process.env.CLIENT_ORIGIN = clientOrigin;
  process.env.PORT = new URL(apiOrigin).port;
  ({ db } = await import('../../../../Server/db/connection.js'));
  ({ server } = await import('../../../../Server/index.js'));
  if (!server.listening) await once(server, 'listening');
  db.prepare('UPDATE EventDetails SET date=? WHERE Id=?').run('2099-11-25', 'machine');
});

test.afterAll(async () => {
  if (server?.listening) await new Promise((done) => server.close(done));
  db?.close();
  if (directory && path.dirname(path.resolve(directory)) === tempRoot &&
    path.basename(directory).startsWith('raznoboy-browser-')) {
    await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

const newEmail = () => randomUUID() + '@example.org';
const password = 'BrowserTest-2026';

test('сохраняет концерт после входа и показывает его в профиле и избранном', async ({ page }) => {
  await page.goto('/');
  const collections = page.getByRole('region', { name: 'Подборки' });
  await expect(collections.getByRole('heading', { level: 3 })).toHaveCount(3);
  await expect(collections.getByRole('link')).toHaveCount(9);
  const favorites = page.getByRole('button', { name: 'Избранное', exact: true });
  const agenda = page.locator('#af-agenda');
  await favorites.click();
  await expect(page).toHaveURL(/\/favorites$/);
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');
  await agenda.getByRole('link', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Ffavorites$/);
  await page.getByRole('link', { name: 'Создать аккаунт' }).click();
  await page.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page).toHaveURL(/\/favorites$/);

  await page.goto('/events/machine');
  const concert = page.getByRole('dialog', { name: /Machine Girl/ });
  const name = /Сохранить концерт.*Machine Girl/;
  await concert.getByRole('link', { name }).click();
  await page.getByRole('link', { name: 'Создать аккаунт' }).click();
  await page.getByLabel('Имя', { exact: true }).fill('Слушатель');
  await page.getByLabel('Электронная почта').fill(newEmail());
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page).toHaveURL(/\/events\/machine#bookmark$/);

  const bookmark = concert.getByRole('button', { name });
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/profile');
  const saved = page.getByRole('region', { name: 'Сохранённые концерты' });
  await expect(saved.getByRole('link', { name: /Machine Girl/ })).toBeVisible();
  await page.reload();
  await expect(saved.getByRole('link', { name: /Machine Girl/ })).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть' }).click();
  await favorites.click();
  const poster = agenda.getByRole('link', { name: /Подробнее о Machine Girl/ });
  await expect(poster).toBeVisible();
  await expect(agenda.getByRole('article')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Поиск событий' }).fill('Нет такого концерта');
  await expect(agenda.getByText('Событий по выбранным фильтрам нет.')).toBeVisible();
  await agenda.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await poster.click();
  await expect(concert).toBeVisible();
  await concert.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page).toHaveURL(/\/favorites$/);
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');

  await agenda.getByRole('button', { name }).click();
  await expect(agenda.getByText('Пока нет сохранённых концертов.')).toBeVisible();
  await page.goto('/profile');
  await expect(saved).toBeVisible();
  await expect(saved.getByRole('link', { name: /Machine Girl/ })).toHaveCount(0);
});

test('администратор даёт доступ артисту, возвращает афишу с замечанием и публикует исправления', async ({ page, browser, request }) => {
  const adminEmail = newEmail(), artistEmail = newEmail();
  for (const [email, name] of [[adminEmail, 'Модератор'], [artistEmail, 'Артист']]) {
    const response = await request.post(apiOrigin + '/api/accounts', {
      headers: { 'X-Afisha-Request': '1' }, data: { name, email, password },
    });
    expect(response.status()).toBe(201);
  }
  const { accountByEmail, grantAdministrator } = await import('../../../../Server/db/accounts.js');
  grantAdministrator(accountByEmail(adminEmail).id);
  async function login(screen, email, path) {
    await screen.goto(path);
    await screen.getByLabel('Электронная почта').fill(email);
    await screen.getByLabel('Пароль').fill(password);
    await screen.getByRole('button', { name: 'Войти', exact: true }).click();
  }

  await login(page, adminEmail, '/admin');
  await expect(page.getByRole('heading', { name: 'Кабинет администратора' })).toBeVisible();
  await page.getByRole('button', { name: 'Аккаунты', exact: true }).click();
  await page.getByLabel('Почта или номер аккаунта').fill(artistEmail);
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  await page.getByRole('button', { name: 'Выдать роль артиста' }).click();
  await expect(page.getByRole('status')).toHaveText('Роль артиста выдана.');

  const artist = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(artist, artistEmail, '/artist');
  await artist.getByRole('button', { name: 'Новая афиша' }).click();
  const data = {
    'Название концерта': 'Афиша для проверки', 'Исполнитель': 'Тестовый артист', 'Жанр или формат': 'Лайв',
    'Город': 'Париж', 'Площадка': 'Тестовый зал', 'Дата': '2099-12-10', 'Время': '20:00',
    'HTTPS-ссылка на обложку': 'https://example.org/cover.jpg',
    'HTTPS-ссылка на страницу организатора': 'https://example.org/concert',
    'Описание': 'Первое описание.',
  };
  for (const [label, value] of Object.entries(data)) await artist.getByLabel(label, { exact: true }).fill(value);
  await artist.getByLabel('Музыкальное направление').selectOption('modern');
  const submit = artist.getByRole('button', { name: 'Отправить на проверку' });
  await submit.click();
  await expect(artist.getByRole('status')).toHaveText('Афиша отправлена на проверку.');
  expect(await artist.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: 'Заявки', exact: true }).click();
  await page.getByRole('button', { name: /Афиша для проверки/ }).click();
  await page.getByLabel('Замечание для артиста').fill('Уточните программу.');
  await page.getByRole('button', { name: 'Вернуть на доработку' }).click();
  await expect(page.getByText('Афиша возвращена артисту.')).toBeVisible();

  await artist.getByRole('button', { name: 'Обновить список' }).click();
  await artist.getByRole('button', { name: /Афиша для проверки/ }).click();
  await expect(artist.getByText('Замечание · Уточните программу.')).toBeVisible();
  await artist.getByLabel('Описание').fill('Уточнённая программа.');
  await submit.click();
  await expect(artist.getByRole('status')).toHaveText('Афиша отправлена на проверку.');
  await page.getByRole('button', { name: 'Обновить список' }).click();
  await page.getByRole('button', { name: /Афиша для проверки/ }).click();
  await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
  await page.getByRole('button', { name: 'Подтвердить публикацию' }).click();
  await expect(page.getByText('Афиша опубликована.')).toBeVisible();
  await page.getByRole('button', { name: 'Проверено', exact: true }).click();
  await page.getByRole('button', { name: /Афиша для проверки.*Опубликовано/ }).click();
  await page.getByRole('link', { name: 'Открыть в афише' }).click();
  await expect(page.getByRole('dialog', { name: 'Афиша для проверки' })).toContainText('Уточнённая программа.');
  await artist.close();
});

test('TC-01 — гость регистрируется, покупает билет и возвращает его после обновления', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/events/machine');
  await page.getByRole('link', { name: 'Купить билет' }).click();
  await expect(page.getByRole('dialog', { name: 'Вход' })).toBeVisible();
  await expect(page).toHaveURL((url) => url.searchParams.get('next') === '/events/machine/checkout');

  await page.getByRole('link', { name: 'Создать аккаунт' }).click();
  await page.getByLabel('Имя', { exact: true }).fill('Платон');
  await page.getByLabel('Электронная почта').fill(newEmail());
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page.getByRole('dialog', { name: 'Оформление билета' })).toBeVisible();
  const hall = page.getByRole('group', { name: 'Тестовый зал' });
  await expect(hall.getByRole('button')).toHaveCount(48);
  const confirm = page.getByRole('button', { name: 'Подтвердить покупку' });
  await expect(confirm).toBeDisabled();
  const place = hall.getByRole('button', { name: 'Ряд 3, место 6', exact: true });
  await place.click();
  await expect(place).toHaveAttribute('aria-pressed', 'true');
  expect(await hall.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);

  const purchases = [];
  const refunds = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url() === apiOrigin + '/api/tickets/machine') {
      purchases.push(request.postDataJSON());
    }
    if (request.method() === 'DELETE' && request.url().startsWith(apiOrigin + '/api/tickets/')) {
      refunds.push(request.url());
    }
  });
  await confirm.click();
  await expect(page.getByRole('dialog', { name: 'Профиль' })).toBeVisible();
  const confirmation = page.getByText(/Билет № RZ-\d+ оформлен/);
  await expect(confirmation).toBeVisible();
  const ticketLabel = (await confirmation.textContent()).split(' оформлен')[0];
  expect(purchases).toEqual([{
    requestId: expect.stringMatching(/^[\da-f-]{36}$/i),
    seat: { row: 3, number: 6 },
  }]);

  await page.reload();
  const ticket = page.getByRole('listitem').filter({ hasText: 'Machine Girl' });
  await expect(ticket.getByText(ticketLabel, { exact: true })).toBeVisible();
  await expect(ticket.getByText('Ряд 3, место 6', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await ticket.getByRole('link', { name: 'Скачать PDF' }).click();
  const pdf = await download;
  expect(pdf.suggestedFilename()).toMatch(/^RZ-\d+\.pdf$/);
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
  const second = await page.context().newPage();
  await second.goto('/events/machine/checkout');
  await expect(second.getByRole('button', { name: 'Ряд 3, место 6, занято', exact: true })).toBeDisabled();
  const returnButton = ticket.getByRole('button', { name: 'Вернуть билет' });
  const cancel = ticket.getByRole('button', { name: 'Нет', exact: true });
  await returnButton.press('Enter');
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(returnButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(ticket.getByRole('button', { name: 'Да, вернуть' })).toBeFocused();
  const refund = page.waitForResponse((response) =>
    response.request().method() === 'DELETE' && response.url().startsWith(apiOrigin + '/api/tickets/'),
  );
  await page.keyboard.press('Enter');
  expect((await refund).status()).toBe(200);
  await expect(page.getByText(/Билет № RZ-\d+ возвращён/)).toBeVisible();
  await expect(ticket).toHaveCount(0);
  await second.reload();
  await expect(second.getByRole('button', { name: 'Ряд 3, место 6', exact: true })).toBeEnabled();
  await second.close();
  expect(refunds).toHaveLength(1);
  const { logFile } = await import('../../../../Server/middleware/logger.js');
  await expect.poll(async () => readFile(logFile, 'utf8')).toMatch(/POST \/api\/tickets\/machine 200 .* user=\d+/);
  await expect.poll(async () => readFile(logFile, 'utf8')).toMatch(/DELETE \/api\/tickets\/\d+ 200 .* user=\d+/);
});

test('вход и профиль доступны при сбое каталога, карточку можно загрузить повторно', async ({ page, request }) => {
  const email = newEmail();
  const registration = await request.post(apiOrigin + '/api/accounts', {
    headers: { 'X-Afisha-Request': '1' },
    data: { name: 'Зритель', email, password },
  });
  expect(registration.status()).toBe(201);

  let catalogUnavailable = true;
  await page.route(apiOrigin + '/api/events', (route) => catalogUnavailable
    ? route.fulfill({
        status: 503,
        headers: { 'Access-Control-Allow-Origin': clientOrigin, 'Access-Control-Allow-Credentials': 'true' },
        json: { error: 'Каталог временно недоступен.' },
      })
    : route.continue());

  await page.goto('/login');
  const login = page.getByRole('dialog', { name: 'Вход' });
  await login.getByLabel('Электронная почта').fill(email);
  await login.getByLabel('Пароль').fill(password);
  await login.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('dialog', { name: 'Профиль' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Профиль' })).toBeVisible();

  await page.goto('/events/machine');
  const catalog = page.getByRole('dialog', { name: 'Афиша' });
  await expect(catalog.getByText('Каталог временно недоступен.')).toBeVisible();
  catalogUnavailable = false;
  await catalog.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('dialog', { name: /Machine Girl/ })).toBeVisible();
});

test('TC-02 — поиск и фильтры на мобильном экране, вход и изменение рейтинга', async ({ page, request }) => {
  const email = newEmail();
  const registration = await request.post(apiOrigin + '/api/accounts', {
    headers: { 'X-Afisha-Request': '1' },
    data: { name: 'Зритель', email, password },
  });
  expect(registration.status()).toBe(201);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'На слуху' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Поиск событий' });
  await search.fill('ведьмак');
  await expect(page.getByRole('heading', { name: 'Результаты поиска' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The Witcher in Concert' })).toBeVisible();
  await page.getByRole('button', { name: 'Классика' }).click();
  await page.getByRole('combobox', { name: 'Город' }).selectOption('Берлин');
  await expect(page.getByText('Событий по выбранным фильтрам нет.')).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Город' })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Вся музыка' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const weekend = page.getByRole('button', { name: /выходной/ }).first();
  await expect(weekend.getByText('I', { exact: true })).toBeVisible();

  await search.fill('ведьмак');
  await page.getByRole('link', { name: 'Подробнее о The Witcher in Concert' }).click();
  await page.getByRole('link', { name: 'Войти и оценить' }).click();
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/witcher#rating$/);
  const rating = page.locator('#rating');
  await expect(rating.getByText('4,8 / 5')).toBeVisible();
  const foil = rating.locator('.af-star-foil').first();
  const face = rating.locator('.af-star-face').first();
  await expect(foil).toBeVisible();
  expect(await foil.evaluate(el => getComputedStyle(el, '::after').backgroundBlendMode)).toBe('normal');
  await rating.getByRole('radio', { name: '5 из 5' }).check();
  await expect(face).toHaveCSS('background-color', 'rgb(214, 251, 99)');
  const first = rating.getByRole('radio', { name: '1 из 5' });
  await first.check();
  await expect(face).toHaveCSS('background-color', 'rgb(255, 86, 100)');
  await expect(rating.locator('.af-rating-star').first()).toHaveCSS('color', 'rgb(214, 251, 99)');
  await first.click();
  await expect(foil).toBeVisible();
  await expect(rating.locator('.af-filled')).toHaveCount(0);
  await rating.getByRole('radio', { name: '2 из 5' }).check();
  await rating.getByRole('button', { name: 'Сохранить оценку' }).click();
  await expect(rating.getByText('4,5 / 5')).toBeVisible();
  await expect(rating.getByText(/голосов: 11/)).toBeVisible();
  await expect(rating.getByRole('button', { name: 'Изменить оценку' })).toBeDisabled();
  await rating.getByRole('button', { name: 'Удалить оценку' }).click();
  await expect(rating.getByText('4,8 / 5')).toBeVisible();
  await expect(rating.getByText(/голосов: 10/)).toBeVisible();
});

test('отзывы — после входа можно опубликовать, прочитать в другом браузере, изменить и удалить', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/events/witcher');
  const reviews = page.getByRole('region', { name: 'Отзывы' });
  await expect(reviews.getByText('Пока отзывов нет.')).toBeVisible();
  await reviews.getByRole('link', { name: 'Войти и написать отзыв' }).click();
  await page.getByRole('link', { name: 'Создать аккаунт' }).click();
  await page.getByLabel('Имя', { exact: true }).fill('Зритель с балкона');
  await page.getByLabel('Электронная почта').fill(newEmail());
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page).toHaveURL(/\/events\/witcher#reviews$/);

  await page.goto('/profile');
  const profile = page.getByRole('dialog', { name: 'Профиль' });
  await expect(profile.getByRole('button', { name: 'Добавить аватар' })).toBeVisible();
  await profile.locator('input[type=file]').setInputFiles('public/art/header-lava-poster.jpg');
  const profileAvatar = profile.locator('.af-avatar img');
  await expect(profileAvatar).toBeVisible();
  await expect.poll(() => profileAvatar.evaluate((img) => [img.naturalWidth, img.naturalHeight])).toEqual([160, 160]);
  const avatarSource = await profileAvatar.getAttribute('src');
  await page.goto('/events/witcher#reviews');

  await reviews.getByRole('button', { name: 'Написать отзыв' }).click();
  const field = reviews.getByRole('textbox', { name: 'Ваш отзыв' });
  await expect(field).toBeFocused();
  await field.fill('   ');
  await reviews.getByRole('button', { name: 'Опубликовать отзыв' }).click();
  await expect(reviews.getByText('Введите текст отзыва.')).toBeVisible();

  const body = 'Оркестр звучал объёмно. Особенно запомнились струнные.';
  await field.fill(body);
  await reviews.getByRole('button', { name: 'Опубликовать отзыв' }).click();
  await expect(reviews.getByText('Выберите оценку от 1 до 5.')).toBeVisible();
  await reviews.getByRole('radio', { name: '4 из 5' }).check();
  await reviews.getByRole('button', { name: 'Опубликовать отзыв' }).click();
  await expect(reviews.getByText(body, { exact: true })).toBeVisible();
  await expect(reviews.getByRole('img', { name: 'Оценка 4 из 5' })).toBeVisible();
  await expect(page.locator('#rating').getByText(/голосов: 11/)).toBeVisible();
  await page.reload();
  await expect(reviews.getByText('Зритель с балкона', { exact: true })).toBeVisible();
  await expect(reviews.getByText(body, { exact: true })).toBeVisible();

  const guest = await browser.newPage();
  try {
    await guest.goto(clientOrigin + '/events/witcher#reviews');
    const publicReviews = guest.getByRole('region', { name: 'Отзывы' });
    await expect(publicReviews.getByText(body, { exact: true })).toBeVisible();
    await expect(publicReviews.locator('.af-avatar img')).toHaveAttribute('src', avatarSource);
    await expect(publicReviews.getByRole('img', { name: 'Оценка 4 из 5' })).toBeVisible();
    await expect(publicReviews.getByRole('button', { name: 'Редактировать отзыв' })).toHaveCount(0);
  } finally {
    await guest.close();
  }

  await reviews.getByRole('button', { name: 'Редактировать отзыв' }).click();
  await expect(field).toHaveValue(body);
  await expect(reviews.getByRole('radio', { name: '4 из 5' })).toBeChecked();
  await field.fill('Хочу ещё раз услышать эту программу.');
  await reviews.getByRole('radio', { name: '5 из 5' }).check();
  await reviews.getByRole('button', { name: 'Сохранить отзыв' }).click();
  await expect(reviews.getByRole('listitem')).toHaveCount(1);
  await expect(reviews.getByText('Хочу ещё раз услышать эту программу.')).toBeVisible();
  await expect(reviews.getByRole('img', { name: 'Оценка 5 из 5' })).toBeVisible();
  await expect(page.locator('#rating').getByText(/голосов: 11/)).toBeVisible();
  await reviews.getByRole('button', { name: 'Удалить отзыв' }).click();
  await reviews.getByRole('button', { name: 'Да, удалить' }).click();
  await expect(reviews.getByText('Пока отзывов нет.')).toBeVisible();
});

test('треугольник на втором слайде открывает обычный плеер YouTube', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await page.route('https://www.youtube.com/embed/**', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<title>YouTube</title>',
  }));
  await page.goto('/events/witcher');
  const gallery = page.getByRole('figure', { name: 'Афиша, видео и фотографии' });
  const stage = gallery.locator('.af-gallery-stage');
  await expect(gallery.getByRole('button', { name: 'Афиша' })).toHaveAttribute('aria-pressed', 'true');
  await expect(gallery.getByRole('button', { name: 'Афиша' })).toHaveText('*');
  const before = await stage.boundingBox();
  await gallery.getByRole('button', { name: 'Следующий слайд' }).click();
  await expect(gallery.getByRole('button', { name: 'Видео', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(gallery.locator('iframe')).toHaveCount(0);
  const play = gallery.getByRole('button', { name: 'Воспроизвести видео' });
  await expect(play).toHaveText('');
  await play.click();
  await expect(gallery.locator('iframe')).toHaveAttribute('src', /www\.youtube\.com\/embed\/[\w-]{11}\?autoplay=1/);
  await expect(page.locator('script[src="https://www.youtube.com/iframe_api"]')).toHaveCount(0);
  await page.clock.fastForward(16000);
  await expect(gallery.locator('iframe')).toHaveCount(1);
  await expect(stage.getByRole('link')).toHaveCount(0);
  await gallery.getByRole('button', { name: 'Следующий слайд' }).click();
  await expect(gallery.locator('iframe')).toHaveCount(0);
  await stage.locator('img').evaluate((img) => img.decode());
  await expect(gallery.getByRole('button', { name: 'Фото 1' })).toHaveAttribute('aria-pressed', 'true');
  await gallery.getByRole('button', { name: 'Следующий слайд' }).press('ArrowRight');
  await expect(gallery.getByRole('button', { name: 'Фото 2' })).toHaveAttribute('aria-pressed', 'true');
  await stage.locator('img').evaluate((img) => img.decode());
  const after = await stage.boundingBox();
  expect(after?.width).toBe(before?.width);
  expect(after?.height).toBe(before?.height);
});

test('карусель ждёт готовности новой обложки и показывает одну афишу в переходе', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const feature = page.locator('#af-feature');
  const cover = page.locator('#af-spot-cover');
  const poster = cover.getByRole('link');
  const caption = feature.getByRole('heading', { level: 2 });
  await poster.locator('img').evaluate((img) => img.decode());
  const before = await cover.boundingBox();
  const original = await poster.getAttribute('href');
  const originalCover = await poster.locator('img').getAttribute('src');
  const originalTitle = await caption.textContent();

  // Отпускаем декодирование вручную, чтобы проверить кадр во время загрузки.
  await page.evaluate(() => {
    const decode = Image.prototype.decode;
    Image.prototype.decode = function () {
      return new Promise((resolve, reject) => {
        document.addEventListener('release-test-poster', () => decode.call(this).then(resolve, reject), { once: true });
        document.documentElement.dataset.testPosterLoading = 'true';
      });
    };
  });
  await page.getByRole('button', { name: 'Следующее событие' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-test-poster-loading', 'true');
  await expect(feature).toHaveAttribute('aria-busy', 'true');
  await expect(caption).toHaveText(originalTitle);
  await expect(poster).toHaveAttribute('href', original);
  await expect(cover.locator('img')).toHaveCount(1);

  await page.evaluate(() => document.dispatchEvent(new Event('release-test-poster')));
  await expect(poster).not.toHaveAttribute('href', original);
  await expect(caption).not.toHaveText(originalTitle);
  await expect(feature).toHaveAttribute('aria-busy', 'false');
  await expect(cover.locator('img')).toHaveCount(1);
  await expect(cover.locator('img')).not.toHaveAttribute('src', originalCover);
  await expect(feature.locator('.af-spot-copy:visible')).toHaveCount(1);
  await expect(poster).toHaveCSS('animation-name', 'af-spot-in');
  const after = await cover.boundingBox();
  expect(after?.width).toBe(before?.width);
  expect(after?.height).toBe(before?.height);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(poster).toHaveCSS('animation-name', 'none');
});
