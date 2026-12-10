// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api, ApiError } from '../../src/api';
import { SessionProvider } from '../../src/auth/SessionContext';
import { AppRoutes } from '../../src/routes/AppRoutes';
import * as dates from '../../src/utils/concerts';
import { concert } from '../fixtures';

const day = '2026-11-20';
const emptySession = { user: null, tickets: [], ratings: [] };
const witcher = { ...concert, date: day };
const berlioz = {
  ...concert,
  id: 'berlioz',
  title: 'Берлиоз',
  genre: 'classical',
  city: 'Берлин',
  date: '2026-11-21',
};
const past = { ...concert, id: 'past', title: 'Прошлый концерт', date: '2026-11-19' };

beforeEach(() => {
  vi.spyOn(dates, 'today').mockReturnValue(day);
  vi.spyOn(api, 'session').mockResolvedValue(emptySession);
  vi.spyOn(api, 'events').mockResolvedValue([witcher, berlioz, past]);
  vi.spyOn(api, 'reviews').mockResolvedValue([]);
  vi.spyOn(api, 'seats').mockResolvedValue({ rowCount: 6, seatsPerRow: 8, occupied: [] });
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('ResizeObserver', Observer);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(path = '/') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider><AppRoutes /></SessionProvider>
    </MemoryRouter>,
  );
}

it('показывает концерты на выбранную дату и сбрасывает её при новом поиске', async () => {
  const user = userEvent.setup();
  open();
  const calendar = await screen.findByRole('region', { name: 'Выбрать дату' });
  const saturday = within(calendar).getByRole('button', { name: /21 ноября.*выходной/ });
  await user.click(saturday);
  expect(saturday.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('heading', { name: 'Афиша · 21 ноября' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Берлиоз', level: 3 })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: witcher.title, level: 3 })).toBeNull();

  await user.type(screen.getByRole('searchbox', { name: 'Поиск событий' }), 'Прошлый');
  expect(saturday.getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('heading', { name: 'Архив' })).toBeTruthy();
  await user.click(screen.getByRole('link', { name: 'Подробнее о Прошлый концерт' }));
  const dialog = await screen.findByRole('dialog', { name: past.title });
  expect(within(dialog).queryByRole('link', { name: 'Купить билет' })).toBeNull();
});

it('даёт повторить загрузку каталога и отображает список после ответа API', async () => {
  const user = userEvent.setup();
  const events = vi.mocked(api.events).mockRejectedValueOnce(new Error('Нет связи с сервером.'));
  open();
  const error = await screen.findByRole('alert');
  expect(error.textContent).toContain('Нет связи с сервером.');
  await user.click(within(error).getByRole('button', { name: 'Повторить' }));
  await screen.findByRole('heading', { name: 'Ближайшие события' });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(events).toHaveBeenCalledTimes(2);
});

it('показывает большой список порциями и ищет по всему каталогу', async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 38 }, (_, index) => ({
    ...witcher,
    id: 'concert-' + index,
    title: index === 37 ? 'Редкий концерт' : 'Концерт ' + index,
  }));
  vi.mocked(api.events).mockResolvedValue(rows);
  open();
  await screen.findByRole('button', { name: 'Показать ещё' });
  const agenda = within(document.getElementById('af-agenda'));
  expect(agenda.getAllByRole('article')).toHaveLength(30);
  expect(agenda.queryByRole('heading', { name: 'Редкий концерт' })).toBeNull();

  const search = screen.getByRole('searchbox', { name: 'Поиск событий' });
  await user.type(search, 'Редкий');
  expect(agenda.getByRole('heading', { name: 'Редкий концерт' })).toBeTruthy();
  await user.clear(search);
  await user.click(agenda.getByRole('button', { name: 'Показать ещё' }));
  expect(agenda.getAllByRole('article')).toHaveLength(38);
  expect(agenda.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
});

it('оставляет форму открытой при неверном пароле и возвращает к покупке после входа', async () => {
  const user = userEvent.setup();
  const email = 'viewer@example.org';
  const login = vi.spyOn(api, 'login')
    .mockRejectedValueOnce(new ApiError(401, 'Неверная почта или пароль.'))
    .mockResolvedValue({ ...emptySession, user: { name: 'Зритель' } });
  open('/events/witcher/checkout');
  const dialog = await screen.findByRole('dialog', { name: 'Вход' });
  await user.type(within(dialog).getByLabelText('Электронная почта'), email);
  const password = within(dialog).getByLabelText('Пароль');
  await user.type(password, 'wrong-password');
  await user.click(within(dialog).getByRole('button', { name: 'Войти' }));
  await within(dialog).findByText('Неверная почта или пароль.');
  await user.clear(password);
  await user.type(password, 'right-password');
  await user.click(within(dialog).getByRole('button', { name: 'Войти' }));
  await screen.findByRole('dialog', { name: 'Оформление билета' });
  expect(login.mock.calls).toEqual([
    [{ email, password: 'wrong-password', name: '' }],
    [{ email, password: 'right-password', name: '' }],
  ]);
});
