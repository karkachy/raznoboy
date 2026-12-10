# Разнобой

Музыкальная афиша с поиском, подборками, профилем, оценками, отзывами и демонстрационной покупкой билетов. Клиент написан на React и TypeScript, сервер — на Node.js и Express. SQLite хранит каталог концертов, аккаунты, сессии, голоса, отзывы и оформленные билеты.

## Локальный запуск

Клиент и сервер — два отдельных приложения. У каждого своя папка, свой `package.json` и свой порт:

| Часть | Папка | Порт | Адрес |
|---|---|---|---|
| Сервер (API) | `Server/` | 5198 | http://localhost:5198/api |
| Клиент (сайт) | `client/` | 5173 | http://localhost:5173 |

Понадобятся Node.js 24 или новее, npm и Git. Скачать проект:

```sh
git clone https://github.com/karkachy/raznoboy.git
cd raznoboy
```

Запуск в двух терминалах. В первом сервер:

```sh
cd Server
npm ci
npm start
```

Во втором клиент:

```sh
cd client
npm ci
npm run dev
```

Открой [сайт](http://localhost:5173/). Клиент сам отправляет запросы на `http://localhost:5198/api` (адрес задан в `client/src/api.ts`). Сервер разрешает их через CORS (`Server/middleware/cors.js`).

Посмотреть базу в терминале: `npm run db` в папке `Server` (список таблиц) и `npm run db -- Tickets` (строки таблицы). Скрипт открывает базу только для чтения.

### Кабинеты администратора и артиста

Первый администратор назначается из терминала. Зарегистрируй аккаунт, затем выполни в `Server/` команду
`npm.cmd run admin:grant -- admin@example.org` с почтой этого аккаунта. Если сервер использует
`AFISHA_DATA_DIR`, задай для команды тот же каталог базы. После входа в профиль доступен «Кабинет администратора» (`/admin`).

В «Аккаунтах» администратор находит зарегистрированного пользователя по почте или номеру и выдаёт либо снимает роль артиста.
Артист открывает «Мои концерты» (`/artist`), сохраняет черновик с HTTPS-ссылками на обложку и страницу организатора
и отправляет его на проверку. В «Заявках» администратор либо возвращает афишу с замечанием, либо подтверждает публикацию.
При повторной подаче старые опубликованные данные доступны зрителям до следующего одобрения.

## Сборки Web, Desktop и Android

В трёх приложениях используется один React-интерфейс. Desktop открывает его в окне Electron, Android — в WebView с системной кнопкой «Назад». Сессии создаются отдельно, а билеты и профиль читаются из одной базы через Express.

Собери интерфейс командой `npm run build:apps` в `client/`. Затем запусти Express из `Server/` в режиме, в котором он отдаёт и сборку, и API. Для этого на порту 5198 должен работать один сервер.

```powershell
$env:AFISHA_WEB_ROOT = (Resolve-Path ../client/dist).Path
$env:AFISHA_HOST = '127.0.0.1'
npm.cmd start
```

- **Web.** Открой [локальную афишу](http://127.0.0.1:5198/).
- **Desktop.** В `desktop/` выполни `npm ci` и `npm start`. Для другого стенда задай `AFISHA_SITE_URL` в окружении перед запуском.
- **Android.** Установи JDK 17 или новее, Android SDK 36 и Platform Tools. В `mobile/` выполни `./gradlew.bat assembleDebug`. Установи `app/build/outputs/apk/debug/app-debug.apk` на эмулятор через `adb install -r`. Адрес `10.0.2.2:5198` внутри эмулятора ведёт на запущенный на компьютере API. Для другого стенда передай `-PafishaSiteUrl=https://адрес-стенда` при сборке. Сборка для опубликованного сайта использует HTTPS.

## Тесты и покрытие

| Команда | Папка | Результат |
|---|---|---|
| `npm run test:unit` | `client/` | Проверяет поиск, даты, маршруты, оценку, UUID и HTTP-адаптер отдельно от интерфейса |
| `npm run test:unit` | `Server/` | Проверяет серверные входные данные, CORS и пароли отдельно от Express и SQLite |
| `npm run test:component` | `client/` | Проверяет React-компоненты и страницы из `tests/component/` |
| `npm run test:integration` | `Server/` | Проверяет HTTP, транзакции и миграцию SQLite из `tests/integration/` |
| `npm test` | `client/` или `Server/` | Запускает тесты выбранного приложения |
| `npm run test:coverage` | `client/` | Печатает покрытие TypeScript и сохраняет HTML-отчёт в `client/coverage/index.html` |
| `npm run test:coverage` | `Server/` | Печатает покрытие JavaScript и номера непройденных строк |
| `npm run test:browser` | `client/` | Проверяет покупку, поиск, оценки и отзывы в Chromium |
| `npm run test:qa` | `client/` | Запускает Vitest и Selenium, объединяет покрытые строки в `coverage/qa-summary.json` |
| `npm run test:platforms` | `client/` | Проверяет один билет в Chromium, реальном окне Electron и Android WebView |

Серверные тесты находятся в `Server/tests/unit/` и `Server/tests/integration/`. Интеграционные HTTP-сценарии разложены по функциям в `integration/http/`, а проверки транзакций и миграции SQLite лежат в `integration/sqlite/`. Например, из `Server/` можно запустить только билеты командой `node --test tests/integration/http/tickets.test.js`.

Клиентские тесты находятся в `client/tests/`. Папки `unit/` и `component/` запускаются через Vitest, а внутри `e2e/` лежат наборы `playwright/`, `selenium/` и `platforms/`.

Перед первым запуском Playwright выполни `npx playwright install chromium` в `client/`. Зависимости должны быть установлены в `client/` и `Server/`. На Windows Selenium использует Microsoft Edge. Если Selenium Manager не смог загрузить драйвер, задай `SE_DRIVER_PATH` с путём к совместимому `msedgedriver.exe`. Тесты поднимают сервер с временной SQLite.

Для `test:platforms` сначала собери Web через `npm run build:apps` и Android через `./gradlew.bat assembleDebug "-PafishaSiteUrl=http://10.0.2.2:5229"`. Установи эту сборку на тестовый эмулятор и задай `AFISHA_ANDROID_SERIAL` по выводу `adb devices`. Установи зависимости `desktop/`. Сквозной тест сам поднимет API на порту 5229. Снимки трёх приложений сохраняются в `client/test-results/platforms/`.

[Сценарии и цели в плане тестирования](docs/ПЗ%20-%20план%20тестирования.docx).

## Структура

| Путь | Назначение |
|---|---|
| `client/src/routes/` | Адреса страниц, дерево React Router и защита страниц профиля и покупки |
| `client/src/pages/` | Афиша, концерт, вход, регистрация, оформление и профиль |
| `client/src/components/` | Шапка, календарь, карточки, карусель, рейтинг и общий диалог на Radix UI |
| `client/src/api.ts`, `types.ts` | Адрес сервера, HTTP-запросы к API и типы данных |
| `client/src/auth/SessionContext.tsx` | Доступ к текущему пользователю, билетам и оценкам для компонентов |
| `client/public/` | Готовые обложки, шрифты, текстура и видео для шапки |
| `desktop/main.js` | Окно Electron, меню и профили хранения сессии |
| `mobile/app/src/main/` | Android-приложение, WebView и навигация системной кнопкой |
| `Server/index.js`, `Server/routes/` | Запуск Express и отдельные маршруты аккаунтов, концертов, билетов и оценок |
| `Server/middleware/session.js` | Проверка JWT из HttpOnly cookie и действующей сессии в SQLite |
| `Server/middleware/cors.js` | Разрешение запросов от клиента с порта 5173 |
| `Server/middleware/logger.js` | Вывод каждого запроса к API с кодом ответа в терминал и запись в `Server/logs/requests.log`, включая ошибки 500 |
| `Server/db/` | Всё про базу данных: подключение, SQL-запросы, начальные данные (`seeds/`) |
| `Server/db/schema.sql` | Описание таблиц |
| `Server/db/show.js` | Просмотр таблиц в терминале (`npm run db`) |
| `Server/db/afisha.db` | **Сам файл базы SQLite.** Создаётся при первом запуске |
| `resources/` | Оригиналы обложек, скрипт подготовки AVIF и сведения об авторах |
| `Server/db/seeds/media.json` | Подборки фото и видео для карточек концертов с указанием источников |
| `client/public/gallery/` | Фотографии и кадры из записей, которые открываются после афиши и плеера |

## API

| Метод и адрес | Доступ | Действие |
|---|---|---|
| `GET /api/events` | все | Каталог концертов |
| `GET /api/session` | все | Текущий пользователь, его билеты и рейтинги |
| `POST /api/accounts`, `POST /api/login`, `POST /api/logout` | все | Регистрация, вход, выход |
| `PATCH /api/account` | вошедший | Изменить имя |
| `GET /api/tickets/:eventId/seats` | вошедший | Получить размеры тестового зала и список занятых мест |
| `POST /api/tickets/:eventId` | вошедший | Оформить билет на выбранный ряд и место |
| `DELETE /api/tickets/:number` | владелец билета | Вернуть билет до даты концерта |
| `PUT /api/ratings/:eventId` | вошедший | Поставить или изменить оценку |
| `DELETE /api/ratings/:eventId` | вошедший | Удалить свою оценку |
| `GET /api/reviews/:eventId` | все | Отзывы к концерту |
| `PUT /api/reviews/:eventId` | вошедший | Написать или изменить свой отзыв с оценкой |
| `DELETE /api/reviews/:eventId` | вошедший | Удалить свой отзыв |

При запуске `initializeDatabase()` заполняет каталог и десять исходных оценок на концерт. Отзывы, оценки и билеты сохраняются между запусками. Отзыв показывает текущую оценку автора. В тестовом зале 6 рядов по 8 мест с отдельной занятостью для каждого концерта. Возврат билета освобождает место.

[Памятка для защиты](Клиентская%20часть%20-%20к%20защите.md)
