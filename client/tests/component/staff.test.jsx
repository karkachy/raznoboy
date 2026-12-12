// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api, ApiError } from '../../src/api';
import { SessionProvider } from '../../src/auth/SessionContext';
import { AppRoutes } from '../../src/routes/AppRoutes';
import { concert } from '../fixtures';

const submission = {
  id: 'artist-concert',
  status: 'pending',
  revision: 3,
  author: 'Артист',
  updatedAt: 0,
  comment: null,
  hasPublication: false,
  content: {
    title: concert.title, artist: concert.artist, genre: concert.genre, kind: concert.kind,
    city: concert.city, place: concert.place, date: concert.date, time: concert.time,
    desc: concert.desc, cover: 'https://example.org/cover.jpg', source: concert.source,
  },
};

function open(path, role) {
  vi.spyOn(api, 'session').mockResolvedValue({ user: { name: 'Пользователь', role }, tickets: [], ratings: [] });
  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider><AppRoutes /></SessionProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('после конфликта решения обновляет очередь и снимает с экрана устаревшую заявку', async () => {
  const user = userEvent.setup();
  const queue = vi.spyOn(api, 'submissions')
    .mockResolvedValueOnce([submission])
    .mockResolvedValue([]);
  const decide = vi.spyOn(api, 'decideSubmission')
    .mockRejectedValue(new ApiError(409, 'Заявка уже изменилась.'));
  open('/admin', 'admin');

  await user.click(await screen.findByRole('button', { name: 'Заявки' }));
  await user.click(await screen.findByRole('button', { name: /The Witcher in Concert/ }));
  await user.click(screen.getByRole('button', { name: 'Опубликовать', exact: true }));
  await user.click(screen.getByRole('button', { name: 'Подтвердить публикацию' }));

  expect(decide).toHaveBeenCalledExactlyOnceWith(submission.id, 3, 'published', '');
  expect((await screen.findByRole('alert')).textContent).toBe('Заявка уже изменилась.');
  await screen.findByText('Нет заявок на проверку.');
  expect(queue.mock.calls).toEqual([[false], [false]]);
  expect(screen.queryByRole('heading', { name: submission.content.title })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Подтвердить публикацию' })).toBeNull();
});

it('после публикации открывает следующую заявку с чистым полем замечания', async () => {
  const user = userEvent.setup();
  const next = {
    ...submission, id: 'next-concert',
    content: { ...submission.content, title: 'Следующий концерт' },
  };
  vi.spyOn(api, 'submissions').mockResolvedValueOnce([submission, next]).mockResolvedValue([next]);
  vi.spyOn(api, 'decideSubmission').mockResolvedValue({ status: 'published' });
  open('/admin', 'admin');

  await user.click(await screen.findByRole('button', { name: 'Заявки' }));
  await user.click(await screen.findByRole('button', { name: /The Witcher in Concert/ }));
  await user.type(screen.getByRole('textbox', { name: 'Замечание для артиста' }), 'Черновик замечания');
  await user.click(screen.getByRole('button', { name: 'Опубликовать', exact: true }));
  await user.click(screen.getByRole('button', { name: 'Подтвердить публикацию' }));

  const title = await screen.findByRole('heading', { name: 'Следующий концерт' });
  expect(document.activeElement).toBe(title);
  expect(screen.getByText('Афиша опубликована.')).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'Замечание для артиста' }).value).toBe('');
});

it('оставляет введённый текст и прежнюю версию после сбоя сохранения черновика', async () => {
  const user = userEvent.setup();
  const draft = { ...submission, status: 'draft' };
  const text = 'Уточнённая программа.';
  vi.spyOn(api, 'artistEvents').mockResolvedValue([draft]);
  const save = vi.spyOn(api, 'saveDraft')
    .mockRejectedValueOnce(new ApiError(503, 'Сохранение временно недоступно.'))
    .mockResolvedValue({ ...draft, revision: 4, content: { ...draft.content, desc: text } });
  open('/artist', 'artist');

  await user.click(await screen.findByRole('button', { name: /The Witcher in Concert/ }));
  const desc = screen.getByRole('textbox', { name: 'Описание' });
  await user.clear(desc);
  await user.type(desc, text);
  const saveButton = screen.getByRole('button', { name: 'Сохранить черновик' });
  await user.click(saveButton);

  expect((await screen.findByRole('alert')).textContent).toBe('Сохранение временно недоступно.');
  expect(desc.value).toBe(text);
  expect(saveButton.disabled).toBe(false);
  await user.click(saveButton);
  await screen.findByText('Черновик сохранён.');
  expect(save.mock.calls).toEqual([
    [draft.id, 3, { ...draft.content, desc: text }],
    [draft.id, 3, { ...draft.content, desc: text }],
  ]);
  expect(saveButton.disabled).toBe(true);
});

it('защищает правки артиста при переключении и показывает отправленную афишу без формы', async () => {
  const user = userEvent.setup();
  const draft = { ...submission, status: 'draft' };
  const pending = { ...submission, id: 'pending', content: { ...submission.content, title: 'Вторая афиша' } };
  vi.spyOn(api, 'artistEvents').mockResolvedValue([draft, pending]);
  const discard = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  open('/artist', 'artist');

  await user.click(await screen.findByRole('button', { name: /The Witcher in Concert/ }));
  const description = screen.getByRole('textbox', { name: 'Описание' });
  await user.type(description, ' Новая строка');
  await user.click(screen.getByRole('button', { name: /Вторая афиша/ }));
  expect(description.value).toContain('Новая строка');
  await user.click(screen.getByRole('button', { name: /Вторая афиша/ }));
  expect(discard).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('textbox', { name: 'Описание' })).toBeNull();
  expect(screen.getByText('Афиша отправлена. Редактирование снова станет доступно после решения.')).toBeTruthy();
});

it('оставляет текущую роль после сбоя API и меняет её после успешного повторного запроса', async () => {
  const user = userEvent.setup();
  const account = { id: 8, role: 'viewer', name: 'Анна', email: 'anna@example.org' };
  vi.spyOn(api, 'submissions').mockResolvedValue([]);
  vi.spyOn(api, 'findAccount').mockResolvedValue(account);
  const change = vi.spyOn(api, 'setArtistRole')
    .mockRejectedValueOnce(new ApiError(503, 'Изменение роли временно недоступно.'))
    .mockResolvedValue({ ...account, role: 'artist' });
  open('/admin', 'admin');

  await user.click(await screen.findByRole('button', { name: 'Аккаунты' }));
  await user.type(screen.getByRole('searchbox', { name: 'Почта или номер аккаунта' }), account.email);
  await user.click(screen.getByRole('button', { name: 'Найти' }));
  const grant = await screen.findByRole('button', { name: 'Выдать роль артиста' });
  await user.click(grant);

  expect((await screen.findByRole('alert')).textContent).toBe('Изменение роли временно недоступно.');
  expect(screen.getByText('Зритель')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Снять роль артиста' })).toBeNull();
  await user.click(grant);
  await screen.findByRole('button', { name: 'Снять роль артиста' });
  expect(change.mock.calls).toEqual([[8, 'artist'], [8, 'artist']]);
  expect(screen.getByText('Артист')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
