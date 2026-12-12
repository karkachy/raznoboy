// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiError } from '../../src/api';
import { SupportPanel } from '../../src/components/SupportPanel';

const row = { id: 7, accountId: 42, subject: 'Билет', closed: 0 };
const thread = { ...row, body: 'Где найти PDF?', replies: [] };
const replied = { ...thread, replies: [{ id: 11, staff: 1, body: 'Откройте профиль.' }] };
const field = name => screen.getByRole('textbox', { name });
const button = name => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('после сбоя загрузки повторно запрашивает список личных обращений', async () => {
  const user = userEvent.setup();
  const list = vi.spyOn(api, 'supportThreads')
    .mockRejectedValueOnce(new ApiError(503, 'Список недоступен'))
    .mockResolvedValue([]);
  render(<SupportPanel />);
  expect(screen.getByRole('status').textContent).toContain('Загружаем');
  expect((await screen.findByRole('alert')).textContent).toBe('Список недоступен');
  await user.click(button('Обновить'));
  await screen.findByText('Обращений нет.');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(list.mock.calls).toEqual([[false, false], [false, false]]);
});

it('игнорирует запоздавший ответ по открытым обращениям после выбора закрытых', async () => {
  const user = userEvent.setup();
  const pending = Promise.withResolvers();
  vi.spyOn(api, 'supportThreads').mockReturnValueOnce(pending.promise)
    .mockResolvedValue([{ ...row, id: 8, subject: 'Архив', closed: 1 }]);
  render(<SupportPanel />);
  await user.selectOptions(screen.getByRole('combobox'), 'closed');
  await screen.findByRole('button', { name: '№ 8 · Архив' });
  await act(async () => pending.resolve([row]));
  expect(button('№ 8 · Архив')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '№ 7 · Билет' })).toBeNull();
});

it('блокирует пустой текст и повторную отправку, после создания открывает новое обращение', async () => {
  const user = userEvent.setup();
  const result = Promise.withResolvers();
  const create = vi.spyOn(api, 'createSupportThread').mockReturnValue(result.promise);
  vi.spyOn(api, 'supportThreads').mockResolvedValueOnce([]).mockResolvedValue([row]);
  const load = vi.spyOn(api, 'supportThread').mockResolvedValue(thread);
  render(<SupportPanel />);
  const submit = button('Создать обращение');
  await user.type(field('Тема'), row.subject);
  await user.type(field('Сообщение'), '   ');
  expect(submit.disabled).toBe(true);
  await user.clear(field('Сообщение'));
  await user.type(field('Сообщение'), thread.body);
  await user.click(submit);
  expect(submit.disabled).toBe(true);
  await user.click(submit);
  expect(create).toHaveBeenCalledExactlyOnceWith(row.subject, thread.body);
  await act(async () => result.resolve({ id: row.id }));
  expect(load).toHaveBeenCalledExactlyOnceWith(false, row.id);
  expect(button('№ 7 · Билет').getAttribute('aria-pressed')).toBe('true');
  expect(field('Тема').value).toBe('');
  expect(field('Сообщение').value).toBe('');
  expect(screen.getByText(thread.body)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Закрыть обращение' })).toBeNull();
});

it('после создания второго обращения не оставляет форму ответа на первое при сбое загрузки', async () => {
  const user = userEvent.setup();
  const next = { ...row, id: 8, subject: 'Оплата' };
  vi.spyOn(api, 'supportThreads').mockResolvedValueOnce([row]).mockResolvedValue([next, row]);
  vi.spyOn(api, 'createSupportThread').mockResolvedValue({ id: next.id });
  vi.spyOn(api, 'supportThread').mockResolvedValueOnce(thread)
    .mockRejectedValueOnce(new ApiError(503, 'Сбой загрузки переписки'))
    .mockResolvedValue({ ...next, body: 'Где чек?', replies: [] });
  render(<SupportPanel />);
  await user.click(await screen.findByRole('button', { name: '№ 7 · Билет' }));
  await screen.findByText(thread.body);
  await user.type(field('Тема'), next.subject);
  await user.type(field('Сообщение'), 'Где чек?');
  await user.click(button('Создать обращение'));
  expect((await screen.findByRole('alert')).textContent).toContain('Обращение № 8 создано.');
  expect(screen.queryByRole('article')).toBeNull();
  await user.click(await screen.findByRole('button', { name: '№ 8 · Оплата' }));
  await screen.findByText('Где чек?');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(api.createSupportThread).toHaveBeenCalledOnce();
});

it('сохраняет текст ответа при ошибке и очищает поле только после успешной отправки', async () => {
  const user = userEvent.setup();
  const answer = 'Нашёл, спасибо!';
  vi.spyOn(api, 'supportThreads').mockResolvedValue([row]);
  vi.spyOn(api, 'supportThread').mockResolvedValue(replied);
  const send = vi.spyOn(api, 'replyToSupportThread')
    .mockRejectedValueOnce(new ApiError(503, 'Повторите отправку'))
    .mockResolvedValue({ ...thread, replies: [...replied.replies, { id: 12, staff: 0, body: answer }] });
  render(<SupportPanel />);
  await user.click(await screen.findByRole('button', { name: '№ 7 · Билет' }));
  await screen.findByText('Поддержка');
  await user.type(field('Ответ'), answer);
  await user.click(button('Отправить ответ'));
  await screen.findByRole('alert');
  expect(field('Ответ').value).toBe(answer);
  await user.click(button('Отправить ответ'));
  await screen.findByText('Автор обращения');
  expect(send.mock.calls).toEqual([[false, row.id, answer], [false, row.id, answer]]);
  expect(screen.getByText(answer)).toBeTruthy();
  expect(field('Ответ').value).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('обновляет открытую переписку и убирает поле ответа, если сотрудник уже закрыл обращение', async () => {
  const user = userEvent.setup();
  vi.spyOn(api, 'supportThreads').mockResolvedValueOnce([row]).mockResolvedValue([]);
  vi.spyOn(api, 'supportThread').mockResolvedValueOnce(thread).mockResolvedValue({ ...replied, closed: 1 });
  render(<SupportPanel />);
  await user.click(await screen.findByRole('button', { name: '№ 7 · Билет' }));
  await screen.findByRole('textbox', { name: 'Ответ' });
  await user.click(button('Обновить'));
  await screen.findByText('Закрыто');
  expect(screen.getByText(replied.replies[0].body)).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Ответ' })).toBeNull();
  expect(screen.queryByRole('listitem')).toBeNull();
});

it('в очереди сотрудник отвечает, закрывает обращение и читает его в архиве', async () => {
  const user = userEvent.setup();
  const archive = { ...replied, closed: 1 };
  const list = vi.spyOn(api, 'supportThreads').mockResolvedValueOnce([row])
    .mockResolvedValueOnce([]).mockResolvedValue([{ ...row, closed: 1 }]);
  const load = vi.spyOn(api, 'supportThread').mockResolvedValueOnce(thread).mockResolvedValue(archive);
  const send = vi.spyOn(api, 'replyToSupportThread').mockResolvedValue(replied);
  const close = vi.spyOn(api, 'closeSupportThread').mockResolvedValue(archive);
  render(<SupportPanel queue />);
  expect(screen.queryByRole('button', { name: 'Создать обращение' })).toBeNull();
  await user.click(await screen.findByRole('button', { name: '№ 7 · Билет' }));
  await screen.findByText('Открыто · Аккаунт № 42');
  await user.type(field('Ответ'), replied.replies[0].body);
  await user.click(button('Отправить ответ'));
  await screen.findByText('Поддержка');
  expect(send).toHaveBeenCalledExactlyOnceWith(true, 7, replied.replies[0].body);
  await user.click(button('Закрыть обращение'));
  await screen.findByText('Обращений нет.');
  expect(close).toHaveBeenCalledExactlyOnceWith(7);
  await user.selectOptions(screen.getByRole('combobox'), 'closed');
  expect(screen.queryByRole('article')).toBeNull();
  await user.click(await screen.findByRole('button', { name: '№ 7 · Билет' }));
  const article = within(await screen.findByRole('article'));
  expect(article.getByText('Закрыто · Аккаунт № 42')).toBeTruthy();
  expect(article.queryByRole('button')).toBeNull();
  expect(load.mock.calls).toEqual([[true, 7], [true, 7]]);
  expect(list.mock.calls).toEqual([[true, false], [true, false], [true, true]]);
});
