import type { HistoryEntry } from './database';

const pageSize = 50;
type List = (before?: string) => Promise<HistoryEntry[]>;

export interface HistoryView {
  entries: HistoryEntry[];
  hasMore: boolean;
  status: 'initial' | 'refresh' | 'more' | 'idle';
  error: string | null;
}

function appendUnique(entries: HistoryEntry[], seen: Set<string>, page: HistoryEntry[]) {
  for (const entry of page) {
    if (!seen.has(entry.id)) {
      entries.push(entry);
      seen.add(entry.id);
    }
  }
}

export class HistoryPages {
  view: HistoryView = { entries: [], hasMore: false, status: 'initial', error: null };
  private revision = 0;
  private loadedPages = 0;
  private cursor?: string;

  constructor(private readonly list: List, private readonly onChange: (view: HistoryView) => void) {}

  private show(changes: Partial<HistoryView>) {
    this.view = { ...this.view, ...changes };
    this.onChange(this.view);
  }

  cancel() { this.revision++; }

  async refresh() {
    const revision = ++this.revision;
    const goal = Math.max(1, this.loadedPages);
    this.show({ status: this.loadedPages ? 'refresh' : 'initial', error: null });
    let cursor: string | undefined;
    const entries: HistoryEntry[] = [];
    const seen = new Set<string>();
    let hasMore = false;
    let pages = 0;
    try {
      do {
        const page = await this.list(cursor);
        if (revision !== this.revision) return;
        appendUnique(entries, seen, page);
        const last = page.at(-1)?.id;
        hasMore = page.length === pageSize && last !== cursor;
        cursor = last;
        pages++;
      } while (hasMore && pages < goal);
      this.loadedPages = pages;
      this.cursor = cursor;
      this.show({ entries, hasMore, status: 'idle' });
    } catch {
      if (revision === this.revision) this.show({ status: 'idle', error: 'Не удалось загрузить историю расчётов.' });
    }
  }

  async loadMore() {
    if (this.view.status !== 'idle' || !this.view.hasMore || !this.cursor) return;
    const revision = ++this.revision;
    const before = this.cursor;
    this.show({ status: 'more', error: null });
    try {
      const page = await this.list(before);
      if (revision !== this.revision) return;
      this.cursor = page.at(-1)?.id;
      if (page.length) this.loadedPages++;
      const entries = this.view.entries.slice();
      appendUnique(entries, new Set(entries.map(entry => entry.id)), page);
      this.show({ entries, status: 'idle',
        hasMore: page.length === pageSize && this.cursor !== before });
    } catch {
      if (revision === this.revision) this.show({ status: 'idle', error: 'Не удалось загрузить предыдущие расчёты.' });
    }
  }

  changed(entry?: HistoryEntry) {
    if (!entry || !this.loadedPages || ['refresh', 'initial'].includes(this.view.status)) {
      void this.refresh();
      return;
    }
    const previous = this.view.entries;
    if (previous.some(item => item.id === entry.id)) return;
    // In one tab, two submitted calculations can finish in a different order.
    const index = previous.findIndex(item => item.createdAt <= entry.createdAt);
    const entries = previous.slice();
    entries.splice(index < 0 ? entries.length : index, 0, entry);
    const limit = this.loadedPages * pageSize;
    if (entries.length > limit && this.view.status !== 'more') {
      entries.length = limit;
      this.cursor = entries.at(-1)?.id;
      this.show({ entries, hasMore: true });
    } else {
      this.show({ entries });
    }
  }
}
