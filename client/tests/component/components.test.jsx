// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../src/api';
import { SessionProvider } from '../../src/auth/SessionContext';
import { ConcertGallery, galleryArtworks } from '../../src/components/ConcertGallery';
import { Header } from '../../src/components/Header';
import { ReviewPanel } from '../../src/components/ReviewPanel';
import { SeatPicker } from '../../src/components/SeatPicker';
import { concert } from '../fixtures';

const hall = { rowCount: 6, seatsPerRow: 8, occupied: [{ row: 2, number: 4 }] };
const guest = { user: null, tickets: [], ratings: [] };
const viewer = { ...guest, user: { name: 'Анна' } };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('схема показывает 48 мест, отмечает занятое, выбранное и свободное', () => {
  const selected = { row: 6, number: 8 };
  render(<SeatPicker hall={hall} selected={selected} onSelect={vi.fn()} />);
  const map = within(screen.getByRole('group', { name: 'Тестовый зал' }));
  expect(map.getAllByRole('button')).toHaveLength(48);
  expect(map.getByRole('button', { name: 'Ряд 2, место 4, занято' }).disabled).toBe(true);
  const marked = map.getByRole('button', { name: 'Ряд 6, место 8' });
  expect(marked.dataset.seatState).toBe('selected');
  expect(marked.getAttribute('aria-pressed')).toBe('true');
  expect(map.getByRole('button', { name: 'Ряд 1, место 1' }).dataset.seatState).toBe('free');
});

it('занятое место не выбирается, а свободное передаёт точные координаты', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<SeatPicker hall={hall} selected={null} onSelect={onSelect} />);
  await user.click(screen.getByRole('button', { name: 'Ряд 2, место 4, занято' }));
  expect(onSelect).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Ряд 3, место 7' }));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith({ row: 3, number: 7 });
});

it('во время оформления схема блокирует смену выбранного места', async () => {
  const onSelect = vi.fn();
  render(<SeatPicker hall={hall} selected={{ row: 1, number: 1 }} busy onSelect={onSelect} />);
  expect(screen.getByRole('group', { name: 'Тестовый зал' }).disabled).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Ряд 1, место 2' }));
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Ряд 1, место 1' }).getAttribute('aria-pressed')).toBe('true');
});

const eventWithGallery = {
  ...concert,
  media: {
    video: { id: 'PL1234567890ABCDE', playlist: true, title: 'Запись концерта' },
    photos: [
      { src: '/first.avif', credit: 'Фото сцены' },
      { src: '/second.avif', credit: 'Фото зала' },
    ],
  },
};

function renderGallery(event = eventWithGallery) {
  function Gallery() {
    const [index, setIndex] = useState(0);
    return <ConcertGallery event={event} index={index} artwork={galleryArtworks(event)[index]} onSelect={setIndex} />;
  }
  return render(<Gallery />);
}

it('галерея с одной афишей показывает обложку без кнопок листания', () => {
  renderGallery(concert);
  expect(screen.getByRole('img', { name: /Афиша/ }).getAttribute('src')).toBe(concert.cover);
  expect(screen.queryByRole('group', { name: 'Слайды' })).toBeNull();
});

it('галерея листает по кругу стрелкой и клавишей вправо', async () => {
  const user = userEvent.setup();
  renderGallery();
  expect(screen.getByRole('button', { name: 'Афиша' }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Предыдущий слайд' }));
  expect(screen.getByRole('img', { name: 'Фото зала' }).getAttribute('src')).toBe('/second.avif');
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('img', { name: /Афиша/ }).getAttribute('src')).toBe(concert.cover);
});

it('галерея переключается горизонтальным свайпом и пропускает вертикальную прокрутку', () => {
  const { container } = renderGallery();
  const stage = () => container.querySelector('.af-gallery-stage');
  fireEvent.touchStart(stage(), { touches: [{ clientX: 120, clientY: 40 }] });
  fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 115, clientY: 130 }] });
  expect(screen.getByRole('button', { name: 'Афиша' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.touchStart(stage(), { touches: [{ clientX: 120, clientY: 40 }] });
  fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 35, clientY: 45 }] });
  expect(screen.getByRole('button', { name: 'Видео' }).getAttribute('aria-pressed')).toBe('true');
});

it('видео использует превью, открывает плейлист по нажатию и снимает плеер при смене слайда', async () => {
  const user = userEvent.setup();
  const { container } = renderGallery();
  await user.click(screen.getByRole('button', { name: 'Видео' }));
  expect(container.querySelector('.af-gallery-preview').getAttribute('src')).toBe('/first.avif');
  expect(screen.queryByTitle('Запись концерта')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Воспроизвести видео' }));
  const url = new URL(screen.getByTitle('Запись концерта').getAttribute('src'));
  expect(url.pathname).toBe('/embed/videoseries');
  expect(url.searchParams.get('list')).toBe(eventWithGallery.media.video.id);
  expect(url.searchParams.get('autoplay')).toBe('1');
  await user.click(screen.getByRole('button', { name: 'Фото 2' }));
  expect(screen.queryByTitle('Запись концерта')).toBeNull();
  expect(screen.getByRole('img', { name: 'Фото зала' })).toBeTruthy();
});

function renderWithSession(element, session) {
  vi.spyOn(api, 'session').mockResolvedValue(session);
  render(<MemoryRouter><SessionProvider>{element}</SessionProvider></MemoryRouter>);
}

function prepareHeader() {
  vi.stubGlobal('matchMedia', () => ({
    matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
}

it('шапка передаёт поисковый запрос и выбранный город, гостя ведёт на вход', async () => {
  prepareHeader();
  const onQuery = vi.fn();
  const onCity = vi.fn();
  renderWithSession(<Header query="" city="" cities={['Берлин']} onQuery={onQuery} onCity={onCity} />, guest);
  const login = await screen.findByRole('link', { name: 'Войти' });
  expect(new URL(login.href).searchParams.get('next')).toBe('/profile');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Rêves' } });
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Город' }), 'Берлин');
  expect(onQuery).toHaveBeenCalledExactlyOnceWith('Rêves');
  expect(onCity).toHaveBeenCalledExactlyOnceWith('Берлин');
});

it('шапка показывает начальную букву имени и открывает профиль пользователя', async () => {
  prepareHeader();
  renderWithSession(<Header query="" city="" cities={[]} onQuery={vi.fn()} onCity={vi.fn()} />, viewer);
  const profile = await screen.findByRole('link', { name: 'Профиль пользователя Анна' });
  expect(profile.textContent).toBe('А');
  expect(profile.getAttribute('href')).toBe('/profile');
});

it('раздел отзывов повторяет запрос после сбоя и показывает звёзды с текстом', async () => {
  const user = userEvent.setup();
  const request = vi.spyOn(api, 'reviews')
    .mockRejectedValueOnce(new Error('Связь потеряна.'))
    .mockResolvedValueOnce([{ id: 1, author: 'Зоя', body: 'Отличный звук.', score: 4, updatedAt: 10, mine: false }]);
  renderWithSession(<ReviewPanel eventId={concert.id} />, guest);
  expect((await screen.findByRole('alert')).textContent).toBe('Связь потеряна.');
  await user.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  expect(await screen.findByText('Отличный звук.')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Оценка 4 из 5' })).toBeTruthy();
  expect(request.mock.calls).toEqual([[concert.id], [concert.id]]);
});

it('форма отзыва проверяет текст и балл и передаёт только заполненные данные', async () => {
  const user = userEvent.setup();
  vi.spyOn(api, 'reviews').mockResolvedValue([]);
  const save = vi.spyOn(api, 'saveReview')
    .mockResolvedValue([{ id: 2, author: 'Анна', body: 'Хорошо слышно оркестр.', score: 5, updatedAt: 10, mine: false }]);
  renderWithSession(<ReviewPanel eventId={concert.id} />, viewer);
  await user.click(await screen.findByRole('button', { name: 'Написать отзыв' }));
  const publish = screen.getByRole('button', { name: 'Опубликовать отзыв' });
  await user.click(publish);
  expect(screen.getByText('Введите текст отзыва.')).toBeTruthy();
  await user.type(screen.getByRole('textbox', { name: 'Ваш отзыв' }), '  Хорошо слышно оркестр.  ');
  await user.click(publish);
  expect(screen.getByText('Выберите оценку от 1 до 5.')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole('radio', { name: '5 из 5' }));
  await user.click(publish);
  expect(await screen.findByText('Хорошо слышно оркестр.')).toBeTruthy();
  expect(save).toHaveBeenCalledExactlyOnceWith(concert.id, 'Хорошо слышно оркестр.', 5);
});
