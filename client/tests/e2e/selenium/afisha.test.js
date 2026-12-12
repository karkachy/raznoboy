import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import { Builder, Browser, By, Key, until } from 'selenium-webdriver';
import { StaleElementReferenceError } from 'selenium-webdriver/lib/error.js';
import { Options as ChromeOptions } from 'selenium-webdriver/chrome.js';
import { Options as EdgeOptions } from 'selenium-webdriver/edge.js';
import { createInstrumenter } from 'istanbul-lib-instrument';
import istanbulCoverage from 'istanbul-lib-coverage';
import { createSourceMapStore } from 'istanbul-lib-source-maps';

const tempRoot = path.resolve(tmpdir());
const coverage = istanbulCoverage.createCoverageMap({});
const evidence = [];
const output = path.resolve('test-results', 'selenium');
const waitMs = 8000;
const password = 'Selenium-2026-test';
let directory, vite, driver, app, db, origin;
let unavailable;

before(async () => {
  directory = await mkdtemp(path.join(tempRoot, 'raznoboy-selenium-'));
  await mkdir(output, { recursive: true });
  vite = await createServer({
    cacheDir: path.join(directory, 'vite'),
    define: { 'import.meta.env.VITE_API_URL': '"/api"' },
    server: { port: 0, host: 'localhost', hmr: false, strictPort: false },
    plugins: [{
      name: 'selenium-test-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const pathname = req.url.split('?')[0];
          if (!pathname.startsWith('/api/')) return next();
          if (unavailable?.(req.method, pathname)) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Временный сбой. Повторите запрос.' }));
            return;
          }
          app(req, res, next);
        });
      },
    }, {
      name: 'selenium-test-coverage',
      enforce: 'post',
      transform(code, id) {
        const file = id.replaceAll('\\', '/');
        if (!file.includes('/src/') || !/\.tsx?$/.test(file)) return;
        const instrumenter = createInstrumenter({ esModules: true, produceSourceMap: true });
        const result = instrumenter.instrumentSync(code, file, this.getCombinedSourcemap());
        return { code: result, map: instrumenter.lastSourceMap() };
      },
    }],
  });
  await vite.listen();
  origin = 'http://localhost:' + vite.httpServer.address().port;
  process.env.AFISHA_DATA_DIR = directory;
  process.env.CLIENT_ORIGIN = origin;
  ({ app } = await import('../../../../Server/app.js'));
  ({ db } = await import('../../../../Server/db/connection.js'));
  db.prepare('UPDATE EventDetails SET date=? WHERE Id=?').run('2099-11-25', 'machine');

  const browser = process.env.SELENIUM_BROWSER ?? (process.platform === 'win32' ? Browser.EDGE : Browser.CHROME);
  const options = ['--headless=new', '--window-size=1360,900', '--disable-dev-shm-usage'];
  driver = await new Builder()
    .forBrowser(browser)
    .setChromeOptions(new ChromeOptions().addArguments(...options))
    .setEdgeOptions(new EdgeOptions().addArguments(...options))
    .build();
  await driver.manage().setTimeouts({ pageLoad: 15000 });
}, { timeout: 90000 });

beforeEach(async () => {
  unavailable = null;
  await open('/');
  await driver.manage().deleteAllCookies();
  await driver.manage().window().setRect({ width: 1360, height: 900 });
});

async function collectCoverage() {
  if (!driver) return;
  const pageCoverage = await driver.executeScript('return window.__coverage__ || {}');
  coverage.merge(pageCoverage);
}

async function open(route) {
  await collectCoverage();
  await driver.get(origin + route);
}

async function reload() {
  await collectCoverage();
  await driver.navigate().refresh();
}

afterEach(async (context) => {
  if (!driver) return;
  await collectCoverage();
  if (context.passed) evidence.push(context.name.split(' ')[0]);
  if (context.error) {
    const safeName = context.name.replace(/[^A-Z0-9-]+/gi, '_');
    await writeFile(path.join(output, safeName + '.png'), await driver.takeScreenshot(), 'base64');
  }
});

after(async () => {
  try {
    if (driver) await driver.quit();
  } finally {
    try {
      await vite?.close();
      db?.close();
      await mkdir('coverage', { recursive: true });
      const sourceCoverage = await createSourceMapStore().transformCoverage(coverage);
      await writeFile('coverage/selenium-coverage.json', JSON.stringify(sourceCoverage.toJSON()));
      await writeFile(path.join(output, 'passed.json'), JSON.stringify(evidence.sort(), null, 2));
    } finally {
      if (directory && path.dirname(path.resolve(directory)) === tempRoot &&
        path.basename(directory).startsWith('raznoboy-selenium-')) {
        await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      }
    }
  }
});

const by = By.css;
async function element(selector) {
  const found = await driver.wait(until.elementLocated(by(selector)), waitMs, selector);
  return driver.wait(until.elementIsVisible(found), waitMs, selector);
}

async function contains(selector, expected) {
  await driver.wait(async () => {
    for (const found of await driver.findElements(by(selector))) {
      try {
        if ((await found.getText()).includes(expected)) return true;
      } catch (error) {
        if (!(error instanceof StaleElementReferenceError)) throw error;
      }
    }
    return false;
  }, waitMs, expected);
}

async function click(selector) {
  const target = await element(selector);
  await driver.wait(until.elementIsEnabled(target), waitMs);
  await target.click();
}

async function fill(selector, value) {
  const input = await element(selector);
  await input.clear();
  await input.sendKeys(value);
}

async function textButton(selector, label) {
  return driver.wait(async () => {
    for (const button of await driver.findElements(by(selector))) {
      if (await button.isDisplayed() && (await button.getText()).trim() === label) return button;
    }
    return false;
  }, waitMs, label);
}

async function submitAuth(email, name = null, candidate = password) {
  if (name !== null) await fill('.af-modal input[name=name]', name);
  await fill('.af-modal input[name=email]', email);
  await fill('.af-modal input[name=password]', candidate);
  await click('.af-modal form button');
}

async function register(name = 'Зритель') {
  const email = randomUUID() + '@example.org';
  await open('/register');
  await submitAuth(email, name);
  await contains('.af-modal h2', 'Профиль');
  return email;
}

async function focused(target) {
  await driver.wait(async () =>
    await driver.executeScript('return document.activeElement === arguments[0]', target), waitMs);
}

test('SEL-07 — доступ к кабинетам, выдача роли, сохранение черновика и публикация', async () => {
  const artistEmail = await register('Артист');
  await open('/admin');
  await contains('.af-staff [role=alert]', 'У аккаунта нет доступа');
  await driver.manage().deleteAllCookies();
  const adminEmail = await register('Модератор');
  const { accountByEmail, grantAdministrator } = await import('../../../../Server/db/accounts.js');
  grantAdministrator(accountByEmail(adminEmail).id);

  async function login(email, route) {
    await driver.manage().deleteAllCookies();
    await open(route);
    await submitAuth(email);
    await element('.af-staff');
  }

  const switchTab = async (label) => (await textButton('.af-staff-switch button', label)).click();
  async function searchAccount(email) {
    await fill('.af-staff-account-form input', email);
    await click('.af-staff-account-form button');
  }

  await login(adminEmail, '/admin');
  await switchTab('Аккаунты');
  await searchAccount('missing@example.org');
  await contains('[role=alert]', 'Аккаунт не найден.');
  await searchAccount(artistEmail);
  await click('.af-staff-account button');
  await contains('.af-staff-accounts [role=status]', 'Роль артиста выдана.');

  unavailable = (method, route) => method === 'GET' && route === '/api/artist/events';
  await login(artistEmail, '/artist');
  await contains('.af-staff [role=alert]', 'Временный сбой');
  unavailable = null;
  await click('.af-staff-feedback button');
  await click('.af-staff-list > button');
  const form = '.af-staff-editor';
  await fill(form + ' input[name=title]', 'Концерт Selenium');
  await click(form + ' button[type=submit]');
  await contains('.af-staff-feedback [role=status]', 'Черновик сохранён.');
  await (await textButton(form + ' button', 'Отправить на проверку')).click();
  await contains('.af-staff-feedback [role=alert]', 'Заполните все поля');
  for (const [field, value] of Object.entries({
    artist: 'Музыкант', kind: 'Лайв', city: 'Париж', place: 'Зал', cover: 'https://example.org/cover.jpg',
    source: 'https://example.org/live', desc: 'Программа выступления',
  })) await fill(form + ' [name=' + field + ']', value);
  await click(form + ' option[value=modern]');
  for (const [field, value] of Object.entries({ date: '2099-12-10', time: '20:00' })) {
    const input = await element(form + ' input[name=' + field + ']');
    await driver.executeScript((node, next) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, next);
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
    }, input, value);
  }
  await (await textButton(form + ' button', 'Отправить на проверку')).click();
  await contains('.af-staff-feedback [role=status]', 'Афиша отправлена на проверку.');

  unavailable = (method, route) => method === 'GET' && route === '/api/admin/submissions';
  await login(adminEmail, '/admin');
  await switchTab('Заявки');
  await contains('.af-staff [role=alert]', 'Временный сбой');
  unavailable = null;
  await click('.af-review-toolbar button');
  await contains('.af-staff-list li', 'Концерт Selenium');
  await click('.af-staff-list li button');
  await (await textButton('.af-staff-actions button', 'Опубликовать')).click();
  await (await textButton('.af-staff-actions button', 'Отмена')).click();
  await (await textButton('.af-staff-actions button', 'Опубликовать')).click();
  await (await textButton('.af-staff-actions button', 'Подтвердить публикацию')).click();
  await contains('.af-staff-feedback [role=status]', 'Афиша опубликована.');
  await switchTab('Проверено');
  await click('.af-staff-list li button');
  await click('.af-staff-detail a[href^="/events/"]');
  await contains('.af-modal h2', 'Концерт Selenium');
  await open('/admin');
  await switchTab('Аккаунты');
  await searchAccount(artistEmail);
  await click('.af-staff-account button');
  await contains('.af-staff-accounts [role=status]', 'Роль артиста снята.');
  await (await textButton('.af-admin-role-actions button', 'Выдать роль сотрудника поддержки')).click();
  await contains('.af-staff-accounts [role=status]', 'Роль сотрудника поддержки выдана.');
  await (await textButton('.af-admin-role-actions button', 'Снять роль сотрудника поддержки')).click();
  await contains('.af-staff-accounts [role=status]', 'Роль сотрудника поддержки снята.');
});

test('SEL-01 — каталог, переключение афиши и галерея на мобильной ширине', async () => {
  await driver.manage().window().setRect({ width: 390, height: 844 });
  await open('/');
  await element('.af-card');
  const headline = '#af-feature .af-spot-copy[aria-hidden=false] h2';
  const city = await (await element('.af-city')).getRect();
  const search = await (await element('.af-search-prompt')).getRect();
  assert.ok(search.y >= city.y + city.height, 'Подсказка поиска должна быть ниже выбора города');
  const poster = await (await element('#af-spot-cover')).getRect();
  const title = await (await element(headline)).getRect();
  assert.ok(title.y >= poster.y + poster.height, 'На телефоне название должно идти под обложкой');
  const hit = await (await element(headline)).getText();
  await click('[aria-label="Следующее событие"]');
  await driver.wait(async () => (await (await element(headline)).getText()) !== hit, waitMs);
  await click('.af-pick');
  await element('.af-day[data-day]');
  await click('[aria-label="Следующие даты"]');
  await click('.af-day[data-day]:nth-child(9)');
  await click('.af-reset');
  await fill('input[type=search]', 'ведьмак');
  await contains('#af-agenda', 'The Witcher in Concert');
  await (await textButton('.af-tabs button', 'Классика')).click();
  await contains('#af-agenda', 'Событий по выбранным фильтрам нет');
  await click('.af-reset-filters');
  await open('/events/witcher');
  await contains('.af-modal h2', 'The Witcher in Concert');
  await click('[aria-label="Видео"]');
  await click('[aria-label="Воспроизвести видео"]');
  assert.match(await (await element('.af-gallery-player iframe')).getAttribute('src'), /youtube\.com\/embed\//);
  await click('[aria-label="Следующий слайд"]');
  await element('.af-gallery-stage img');
  await click('[aria-label="Предыдущий слайд"]');
}, { timeout: 40000 });

test('SEL-02 — регистрация, оформление, восстановление билета и клавиатурный возврат', async () => {
  await open('/events/machine');
  const gallery = await (await element('.af-gallery')).getRect();
  const ticket = await (await element('#bookmark .af-ticket-link')).getRect();
  assert.ok(ticket.y >= gallery.y + gallery.height, 'На ПК покупка должна быть под галереей');
  await click('#bookmark .af-ticket-link');
  await contains('.af-modal h2', 'Вход');
  await click('.af-modal a[href^="/register"]');
  await submitAuth(randomUUID() + '@example.org', 'Покупатель');
  await contains('.af-modal h2', 'Оформление билета');
  await click('.af-seat[aria-label="Ряд 3, место 6"]');
  await click('.af-modal button.af-ticket-link');
  await contains('.af-modal h2', 'Профиль');
  await contains('.af-profile-tickets', 'Ряд 3, место 6');
  const number = await (await element('.af-profile-ticket small')).getText();
  await reload();
  await contains('.af-profile-tickets', number);

  const returnTicket = await textButton('.af-profile-ticket button', 'Вернуть билет');
  await returnTicket.sendKeys(Key.ENTER);
  const no = await textButton('.af-confirm button', 'Нет');
  await focused(no);
  await no.sendKeys(Key.ENTER);
  await focused(await textButton('.af-profile-ticket button', 'Вернуть билет'));
  await (await textButton('.af-profile-ticket button', 'Вернуть билет')).sendKeys(Key.ENTER);
  const yes = await textButton('.af-confirm button', 'Да, вернуть');
  await driver.actions().keyDown(Key.SHIFT).sendKeys(Key.TAB).keyUp(Key.SHIFT).perform();
  await focused(yes);
  await yes.sendKeys(Key.ENTER);
  await contains('.af-profile-tickets', 'Здесь появятся билеты');

  await open('/events/machine/checkout');
  await element('.af-seat[aria-label="Ряд 3, место 6"]');
}, { timeout: 40000 });

test('SEL-03 — вход и профиль во время сбоя каталога, повтор загрузки карточки', async () => {
  const email = await register();
  await (await textButton('.af-modal button', 'Выйти')).click();
  unavailable = (_method, url) => url === '/api/events';
  await open('/login');
  await submitAuth(email, null, 'wrong-password');
  await contains('.af-form-message', 'Неверная почта или пароль');
  await submitAuth(email);
  await contains('.af-modal h2', 'Профиль');
  await reload();
  await contains('.af-modal h2', 'Профиль');
  await open('/events/machine');
  await contains('.af-modal [role=alert]', 'Временный сбой');
  unavailable = null;
  await click('.af-modal button.af-text-button');
  await contains('.af-modal h2', 'Machine Girl');
}, { timeout: 40000 });

test('SEL-04 — персональная оценка, публикация, изменение и удаление отзыва', async () => {
  await register();
  await open('/events/witcher#rating');
  await click('#rating label:has(input[value="2"])');
  await (await textButton('#rating button', 'Сохранить оценку')).click();
  await contains('#rating .af-rating', 'голосов: 11');
  await (await textButton('#rating button', 'Удалить оценку')).click();
  await contains('#rating .af-rating', 'голосов: 10');

  await (await textButton('#reviews button', 'Написать отзыв')).click();
  await (await textButton('#reviews button', 'Опубликовать отзыв')).click();
  await contains('#reviews .af-form-message', 'Введите текст отзыва');
  await fill('#af-review-text', 'Сильное выступление оркестра.');
  await (await textButton('#reviews button', 'Опубликовать отзыв')).click();
  await contains('#reviews .af-form-message', 'Выберите оценку');
  await click('#reviews label:has(input[value="4"])');
  await (await textButton('#reviews button', 'Опубликовать отзыв')).click();
  await contains('.af-review-list', 'Сильное выступление оркестра.');
  assert.equal(await (await element('.af-review-list [role=img]')).getAttribute('aria-label'), 'Оценка 4 из 5');

  await (await textButton('#reviews button', 'Редактировать отзыв')).click();
  await fill('#af-review-text', 'После обновления отзыв сохранён.');
  await click('#reviews label:has(input[value="5"])');
  await (await textButton('#reviews button', 'Сохранить отзыв')).click();
  await reload();
  await contains('.af-review-list', 'После обновления отзыв сохранён.');
  await (await textButton('#reviews button', 'Удалить отзыв')).click();
  await (await textButton('#reviews button', 'Отмена')).click();
  await contains('.af-review-list', 'После обновления отзыв сохранён.');
  await (await textButton('#reviews button', 'Удалить отзыв')).click();
  await (await textButton('#reviews button', 'Да, удалить')).click();
  await contains('#reviews', 'Пока отзывов нет.');
}, { timeout: 40000 });

test('SEL-05 — повтор загрузки зала и изменение имени в профиле', async () => {
  await register();
  await (await textButton('.af-modal button', 'Изменить имя')).click();
  await fill('.af-modal input[name=name]', 'Алекс');
  await (await textButton('.af-modal button', 'Сохранить')).click();
  await contains('.af-profile-name', 'Алекс');
  unavailable = (_method, url) => url.endsWith('/seats');
  await open('/events/machine/checkout');
  await contains('.af-modal [role=alert]', 'Временный сбой');
  unavailable = null;
  await (await textButton('.af-modal button', 'Повторить загрузку схемы')).click();
  await element('.af-seat[aria-label="Ряд 1, место 1"]');
}, { timeout: 40000 });

test('SEL-06 — оформление билета в WebView без crypto.randomUUID', async () => {
  await register();
  const command = await driver.sendAndGetDevToolsCommand('Page.addScriptToEvaluateOnNewDocument', {
    source: 'Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true });',
  });
  try {
    await open('/events/machine/checkout');
    await click('.af-seat[aria-label="Ряд 2, место 5"]');
    await (await textButton('.af-modal button', 'Подтвердить покупку')).click();
    await contains('.af-profile-tickets', 'Ряд 2, место 5');
  } finally {
    await driver.sendAndGetDevToolsCommand('Page.removeScriptToEvaluateOnNewDocument', command);
  }
}, { timeout: 25000 });

test('SEL-08 — зритель создаёт обращение, сотрудник отвечает и закрывает, зритель читает архив', async () => {
  const owner = await register('Зритель');
  const panel = '.af-support-panel';
  const topic = 'Где скачать билет?';
  const answer = 'Откройте Мои билеты в профиле.';
  const mine = '.af-profile-help details:first-child summary';
  await click(mine);
  await contains(panel, 'Обращений нет.');
  await fill(panel + ' input', 'Билет');
  await fill(panel + ' textarea', topic);
  await click(panel + ' form button');
  await contains('.af-support-thread', topic);
  assert.equal((await driver.findElements(by('.af-profile-help summary'))).length, 1);

  await (await textButton('.af-profile-controls button', 'Выйти')).click();
  await element('.af-account[aria-label="Войти"]');
  const worker = await register('Сотрудник');
  const { accountByEmail, setAccountRole } = await import('../../../../Server/db/accounts.js');
  setAccountRole(accountByEmail(worker).id, 'support');
  await reload();
  await click('.af-profile-help details:nth-child(2) summary');
  await click(panel + ' li button');
  await contains('.af-support-thread', topic);
  await fill('.af-support-thread textarea', answer);
  await click('.af-support-thread form button');
  await contains('.af-support-thread .af-support-message', answer);
  await (await textButton('.af-support-thread button', 'Закрыть обращение')).click();
  await contains('.af-support-thread', 'Закрыто');
  await contains(panel, 'Обращений нет.');

  await (await textButton('.af-profile-controls button', 'Выйти')).click();
  await element('.af-account[aria-label="Войти"]');
  await open('/login');
  await submitAuth(owner);
  await click(mine);
  await contains(panel, 'Обращений нет.');
  await click(panel + ' option[value=closed]');
  await click(panel + ' li button');
  await contains('.af-support-thread', 'Закрыто');
  await contains('.af-support-thread strong', 'Поддержка');
  await contains('.af-support-thread .af-support-message', answer);
  assert.equal((await driver.findElements(by('.af-support-thread textarea'))).length, 0);
}, { timeout: 40000 });

test('SEL-09 — загрузка, замена и удаление аватара в мобильном профиле', async () => {
  await driver.manage().window().setRect({ width: 390, height: 844 });
  await register('Анна');
  const file = by('.af-profile-avatar-editor input[type=file]');
  const avatar = '.af-profile-identity .af-avatar';
  async function upload(filename) {
    await (await driver.findElement(file)).sendKeys(path.resolve('public/art', filename));
  }
  async function loadedImage(previous) {
    return driver.wait(async () => {
      const image = await element(avatar + ' img');
      const src = await image.getAttribute('src');
      if (src === previous || !(await image.getProperty('complete'))) return false;
      assert.equal(await image.getProperty('naturalWidth'), 160);
      assert.equal(await image.getProperty('naturalHeight'), 160);
      return src;
    }, waitMs, 'Загрузка аватара 160 × 160');
  }

  await contains(avatar, 'А');
  await upload('calendar-stamp.png');
  const first = await loadedImage();
  await reload();
  assert.equal(await loadedImage(), first);
  await upload('header-lava-poster.jpg');
  const second = await loadedImage(first);
  assert.notEqual(second, first);
  await (await textButton('.af-profile-avatar-editor button', 'Удалить аватар')).click();
  await contains(avatar, 'А');
  await reload();
  await contains(avatar, 'А');
  assert.equal((await driver.findElements(by(avatar + ' img'))).length, 0);
}, { timeout: 30000 });
