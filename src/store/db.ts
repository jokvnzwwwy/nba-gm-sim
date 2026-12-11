// 極簡 IndexedDB 鍵值儲存。所有資料只存在這台裝置。
const DB_NAME = 'nba-gm-sim';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}

export const dbGet = <T>(key: string) => tx<T>('readonly', (s) => s.get(key) as IDBRequest<T>);
export const dbSet = (key: string, value: unknown) => tx('readwrite', (s) => { s.put(value, key); });
export const dbDel = (key: string) => tx('readwrite', (s) => { s.delete(key); });
export const dbClear = () => tx('readwrite', (s) => { s.clear(); });
