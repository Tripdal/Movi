/** Small versioned storage. Missing, corrupt or old data never breaks the app: what cannot be read becomes default. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StoreOptions<T> {
  key: string;
  version: number;
  defaults: T;
  storage: StorageLike | null;
  /** Turns data of an older version into (parts of) the current one. */
  migrate?: (data: Record<string, unknown>, fromVersion: number) => Record<string, unknown>;
}

export interface Store<T> {
  get(): Readonly<T>;
  set(change: Partial<T>): void;
  subscribe(listener: (value: Readonly<T>) => void): () => void;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function createStore<T extends object>(options: StoreOptions<T>): Store<T> {
  let value = load(options);
  const listeners = new Set<(value: Readonly<T>) => void>();
  return {
    get: () => value,
    set(change) {
      value = { ...value, ...change };
      try {
        options.storage?.setItem(options.key, JSON.stringify({ version: options.version, data: value }));
      } catch {
        // Private mode or a full disk. The value still counts until the page is closed.
      }
      listeners.forEach((listener) => listener(value));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function load<T extends object>({ key, version, defaults, storage, migrate }: StoreOptions<T>): T {
  const result = { ...defaults } as Record<string, unknown>;
  try {
    const saved: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
    if (!isRecord(saved) || !isRecord(saved.data)) return { ...defaults };
    const from = typeof saved.version === 'number' ? saved.version : 0;
    const data = from === version ? saved.data : (migrate?.(saved.data, from) ?? {});
    for (const [name, fallback] of Object.entries(defaults)) {
      if (typeof data[name] === typeof fallback && Array.isArray(data[name]) === Array.isArray(fallback)) {
        result[name] = data[name];
      }
    }
  } catch {
    return { ...defaults };
  }
  return result as T;
}

/** `localStorage`, or null when the browser refuses to give it to us. */
export function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
