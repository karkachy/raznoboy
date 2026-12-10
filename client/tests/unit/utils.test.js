import { afterEach, expect, it, vi } from 'vitest';
import { ratingColor } from '../../src/utils/concerts';
import { newRequestId } from '../../src/utils/requestId';

afterEach(() => vi.unstubAllGlobals());

it('ключ оформления использует UUID браузера, когда он доступен', () => {
  const uuid = '2aaddce2-0784-4ef4-904f-04b89f22eed0';
  const randomUUID = vi.fn().mockReturnValue(uuid);
  const getRandomValues = vi.fn();
  vi.stubGlobal('crypto', { randomUUID, getRandomValues });

  expect(newRequestId()).toBe(uuid);
  expect(randomUUID).toHaveBeenCalledOnce();
  expect(getRandomValues).not.toHaveBeenCalled();
});

it('в локальном WebView без randomUUID формируется UUID v4 из случайных байт', () => {
  const getRandomValues = vi.fn((bytes) => bytes.fill(0xff));
  vi.stubGlobal('crypto', { getRandomValues });

  expect(newRequestId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  expect(getRandomValues).toHaveBeenCalledOnce();
  expect(getRandomValues.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
  expect(getRandomValues.mock.calls[0][0]).toHaveLength(16);
});

it('цвет рейтинга плавно смешивается между баллами и сохраняет крайние оттенки', () => {
  expect(ratingColor(1)).toBe('#ff5664');
  expect(ratingColor(1.3)).toBe('#ff5664');
  expect(ratingColor(2.5)).toBe('color-mix(in srgb, #ff974a 50.0%, #ffd051)');
  expect(ratingColor(4.8)).toBe('#d6fb63');
  expect(ratingColor(5)).toBe('#d6fb63');
});
