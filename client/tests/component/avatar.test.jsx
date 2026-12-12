// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api, API_URL, ApiError } from '../../src/api';
import { SessionProvider } from '../../src/auth/SessionContext';
import { Avatar } from '../../src/components/Avatar';
import { ProfilePage } from '../../src/pages/ProfilePage';
import * as images from '../../src/utils/avatarImage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('заменяет недоступный аватар первой буквой имени и загружает сменившуюся картинку', () => {
  const { container, rerender } = render(<Avatar name="ёж" image="old" />);
  const old = container.querySelector('img');
  expect(old.src).toBe(API_URL + '/avatars/old');
  fireEvent.error(old);
  expect(container.textContent).toBe('Ё');
  expect(container.querySelector('img')).toBeNull();
  rerender(<Avatar name="ёж" image="new" />);
  expect(container.querySelector('img').src).toBe(API_URL + '/avatars/new');
});

const session = { user: { name: 'Анна', role: 'viewer', avatar: 'old' }, ratings: [], tickets: [] };

async function openProfile() {
  vi.spyOn(api, 'session').mockResolvedValue(session);
  render(<MemoryRouter><SessionProvider><ProfilePage /></SessionProvider></MemoryRouter>);
  await screen.findByRole('button', { name: 'Сменить аватар' });
  return document.querySelector('input[type=file]');
}

it('сохраняет прежний аватар при сбое и позволяет повторно выбрать тот же файл', async () => {
  const user = userEvent.setup();
  const file = new File(['png'], 'photo.png', { type: 'image/png' });
  const jpeg = new Blob(['converted'], { type: 'image/jpeg' });
  vi.spyOn(images, 'avatarImage').mockResolvedValue(jpeg);
  const send = vi.spyOn(api, 'setAvatar').mockRejectedValueOnce(new ApiError(503, 'Сбой загрузки'))
    .mockResolvedValue({ ...session, user: { ...session.user, avatar: 'new' } });
  const input = await openProfile();
  await user.upload(input, file);
  expect((await screen.findByRole('alert')).textContent).toBe('Сбой загрузки');
  expect(document.querySelector('.af-avatar img').src).toBe(API_URL + '/avatars/old');
  await user.upload(input, file);
  expect(send.mock.calls).toEqual([[jpeg], [jpeg]]);
  expect(document.querySelector('.af-avatar img').src).toBe(API_URL + '/avatars/new');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('при ошибке удаления оставляет изображение, после успешного удаления показывает инициал', async () => {
  const user = userEvent.setup();
  const remove = vi.spyOn(api, 'removeAvatar').mockRejectedValueOnce(new ApiError(503, 'Ошибка удаления'))
    .mockResolvedValue({ ...session, user: { name: 'Анна', role: 'viewer' } });
  await openProfile();
  const button = screen.getByRole('button', { name: 'Удалить аватар' });
  await user.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe('Ошибка удаления');
  expect(document.querySelector('.af-avatar img')).toBeTruthy();
  await user.click(button);
  await screen.findByRole('button', { name: 'Добавить аватар' });
  expect(remove).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.af-avatar').textContent).toBe('А');
  expect(screen.queryByRole('button', { name: 'Удалить аватар' })).toBeNull();
});
