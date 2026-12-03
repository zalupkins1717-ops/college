import { useCallback, useEffect, useRef, useState } from 'react';
import type { NewHistoryEntry } from '../history/database';
import { HistoryPages, type HistoryView } from '../history/pages';
import { historyRepository } from '../history/repository';

export type { HistoryEntry, NewHistoryEntry } from '../history/database';

export function useHistory() {
  const [view, setView] = useState<HistoryView>({ entries: [], status: 'initial', hasMore: false, error: null });
  const [writeError, setWriteError] = useState<string | null>(null);
  const pager = useRef<HistoryPages | null>(null);

  useEffect(() => {
    const pages = new HistoryPages(historyRepository.list, setView);
    pager.current = pages;
    const unsubscribe = historyRepository.subscribe(entry => pages.changed(entry));
    void pages.refresh();
    return () => { pages.cancel(); unsubscribe(); pager.current = null; };
  }, []);

  const change = useCallback(async (operation: () => Promise<void>) => {
    try {
      await operation();
      setWriteError(null);
      return true;
    } catch {
      setWriteError('Не удалось записать изменения в историю. Проверьте соединение с сервером и повторите попытку.');
      return false;
    }
  }, []);
  const save = useCallback((entry: NewHistoryEntry) => change(() => historyRepository.add(entry)), [change]);
  const remove = useCallback((id: string) => change(() => historyRepository.remove(id)), [change]);
  const clear = useCallback(() => change(() => historyRepository.clear()), [change]);
  const refresh = useCallback(() => { void pager.current?.refresh(); }, []);
  const loadMore = useCallback(() => { void pager.current?.loadMore(); }, []);

  return { ...view, error: writeError ?? view.error, readError: view.error, refresh, loadMore, save, remove, clear };
}
