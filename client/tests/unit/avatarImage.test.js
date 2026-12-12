// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { avatarImage } from '../../src/utils/avatarImage';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// jsdom не декодирует изображения. Проверяем координаты, переданные в Canvas.
function prepareCanvas(width, height) {
  const bitmap = { width, height, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  const drawImage = vi.fn();
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage });
  const jpeg = new Blob(['encoded'], { type: 'image/jpeg' });
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(jpeg));
  return { bitmap, drawImage, context, encode, jpeg };
}

it.each([
  ['image/png', 640, 360, 140, 0, 360],
  ['image/webp', 300, 500, 0, 100, 300],
  ['image/jpeg', 160, 160, 0, 0, 160],
])('вырезает центр %s размером %i × %i и возвращает JPEG 160 × 160', async (type, w, h, x, y, side) => {
  const { bitmap, drawImage, encode, jpeg } = prepareCanvas(w, h);
  const file = new File(['photo'], 'avatar', { type });
  await expect(avatarImage(file)).resolves.toBe(jpeg);
  expect(createImageBitmap).toHaveBeenCalledExactlyOnceWith(file);
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(bitmap, x, y, side, side, 0, 0, 160, 160);
  expect(encode.mock.contexts[0]).toMatchObject({ width: 160, height: 160 });
  expect(encode).toHaveBeenCalledExactlyOnceWith(expect.any(Function), 'image/jpeg', 0.88);
  expect(bitmap.close).toHaveBeenCalledOnce();
});

it('отклоняет неподдерживаемый формат до декодирования, даже с расширением .jpg', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn());
  const file = new File(['gif'], 'avatar.jpg', { type: 'image/gif' });
  await expect(avatarImage(file)).rejects.toThrow('Выберите JPEG, PNG или WebP');
  expect(createImageBitmap).not.toHaveBeenCalled();
});

it('принимает ровно 10 МБ, но блокирует файл на один байт больше', async () => {
  const { jpeg } = prepareCanvas(320, 240);
  const file = new File([new Uint8Array(10 * 1024 * 1024)], 'photo.png', { type: 'image/png' });
  await expect(avatarImage(file)).resolves.toBe(jpeg);
  const larger = new File([file, 'x'], 'large.png', { type: file.type });
  await expect(avatarImage(larger)).rejects.toThrow('до 10 МБ');
  expect(createImageBitmap).toHaveBeenCalledOnce();
});

it('показывает понятную ошибку при повреждённом изображении', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')));
  const file = new File(['bad'], 'broken.jpg', { type: 'image/jpeg' });
  await expect(avatarImage(file)).rejects.toThrow('Не удалось открыть изображение.');
});

it('освобождает изображение при недоступном контексте Canvas', async () => {
  const { bitmap, context, encode } = prepareCanvas(320, 240);
  context.mockReturnValue(null);
  await expect(avatarImage(new File([], 'photo.png', { type: 'image/png' })))
    .rejects.toThrow('Не удалось подготовить изображение.');
  expect(encode).not.toHaveBeenCalled();
  expect(bitmap.close).toHaveBeenCalledOnce();
});

it('при сбое кодирования JPEG отклоняет результат и освобождает изображение', async () => {
  const { bitmap, encode } = prepareCanvas(320, 240);
  encode.mockImplementation(done => done(null));
  await expect(avatarImage(new File([], 'photo.png', { type: 'image/png' })))
    .rejects.toThrow('Не удалось подготовить изображение.');
  expect(bitmap.close).toHaveBeenCalledOnce();
});
