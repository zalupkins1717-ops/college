export interface HistoryEntry {
  id: string;
  calculatorId: string;
  title: string;
  createdAt: string;
  inputs: Record<string, string>;
  summary: string;
  details: string[];
  unit: string;
  savedResult?: unknown;
  numericalResult?: {
    value?: number;
    segments?: Array<Array<{ x: number; y: number }>>;
  };
}

export type NewHistoryEntry = Omit<HistoryEntry, 'id' | 'createdAt'>;

export interface HistoryRepository {
  add(entry: NewHistoryEntry): Promise<void>;
  list(before?: string): Promise<HistoryEntry[]>;
  get(id: string): Promise<HistoryEntry>;
  calculate<T>(calculatorId: string, inputs: Record<string, string>, requestId?: string): Promise<{ result: T; entry: HistoryEntry }>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  subscribe(callback: (entry?: HistoryEntry) => void): () => void;
}
