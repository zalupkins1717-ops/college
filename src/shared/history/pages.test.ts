import { expect, it, vi } from 'vitest';
import type { HistoryEntry } from './database';
import { HistoryPages } from './pages';

function entry(i: number): HistoryEntry {
  return { id: String(i), createdAt: new Date(i * 1000).toISOString(), calculatorId: 'area', title: 'Площадь',
    inputs: {}, details: [], summary: String(i), unit: '' };
}

function range(from: number, to: number) {
  return Array.from({ length: from - to + 1 }, (_, i) => entry(from - i));
}

it('читает страницы по последней строке, сохраняет все уникальные записи и останавливается в конце', async () => {
  const api = vi.fn().mockResolvedValueOnce(range(101, 52)).mockResolvedValueOnce(range(51, 2))
    .mockResolvedValueOnce(range(1, 1));
  const pages = new HistoryPages(api, vi.fn());
  await pages.refresh();
  await Promise.all([pages.loadMore(), pages.loadMore()]);
  await pages.loadMore();
  await pages.loadMore();
  expect(api.mock.calls).toEqual([[undefined], ['52'], ['2']]);
  expect(pages.view.entries).toEqual(range(101, 1));
  expect(pages.view.hasMore).toBe(false);
});

it('добавление во время подгрузки и повтор ответа не создают дубликатов', async () => {
  let finish!: (value: HistoryEntry[]) => void;
  const future = new Promise<HistoryEntry[]>(resolve => { finish = resolve; });
  const api = vi.fn().mockResolvedValueOnce(range(50, 1)).mockReturnValueOnce(future);
  const pages = new HistoryPages(api, vi.fn());
  await pages.refresh();
  const next = pages.loadMore();
  pages.changed(entry(51));
  pages.changed(entry(50));
  finish([entry(1), entry(0)]);
  await next;
  expect(pages.view.entries).toEqual(range(51, 0));
  expect(pages.view.hasMore).toBe(false);
});

it('позволяет повторить запрос страницы после сбоя с тем же курсором', async () => {
  const api = vi.fn().mockResolvedValueOnce(range(50, 1)).mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce([]);
  const pages = new HistoryPages(api, vi.fn());
  await pages.refresh();
  await pages.loadMore();
  expect(pages.view.error).toContain('загрузить');
  expect(pages.view.hasMore).toBe(true);
  await pages.loadMore();
  expect(api.mock.calls).toEqual([[undefined], ['1'], ['1']]);
  expect(pages.view).toMatchObject({ error: null, hasMore: false, entries: range(50, 1) });
});

it('после удаления перечитывает показанные страницы, после очистки игнорирует старый ответ', async () => {
  let finish!: (value: HistoryEntry[]) => void;
  const pending = new Promise<HistoryEntry[]>(resolve => { finish = resolve; });
  const api = vi.fn().mockResolvedValueOnce(range(101, 52)).mockResolvedValueOnce(range(51, 2))
    .mockResolvedValueOnce(range(100, 51)).mockResolvedValueOnce(range(50, 1))
    .mockReturnValueOnce(pending).mockResolvedValueOnce([]);
  const pages = new HistoryPages(api, vi.fn());
  await pages.refresh();
  await pages.loadMore();
  await pages.refresh();
  expect(pages.view.entries).toEqual(range(100, 1));
  const stale = pages.loadMore();
  await pages.refresh();
  finish([entry(0)]);
  await stale;
  expect(pages.view).toMatchObject({ hasMore: false, entries: [] });
});
