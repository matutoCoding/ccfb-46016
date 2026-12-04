// IndexedDB 封装(idb)。全部业务数据持久化于此,刷新不丢。
import { openDB, type IDBPDatabase } from 'idb';
import type {
  InspectionRecord,
  PrunePlan,
  RoadSegment,
  Species,
  StoreName,
  TreeInstance,
  WorkOrder,
} from './types';

const DB_NAME = 'street-tree-sim';
const DB_VERSION = 1;

interface Schema {
  species: Species;
  roads: RoadSegment;
  trees: TreeInstance;
  plans: PrunePlan;
  inspections: InspectionRecord;
  orders: WorkOrder;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        d.createObjectStore('species', { keyPath: 'id' });
        d.createObjectStore('roads', { keyPath: 'id' });
        const treeStore = d.createObjectStore('trees', { keyPath: 'id' });
        treeStore.createIndex('roadId', 'roadId');
        const planStore = d.createObjectStore('plans', { keyPath: 'id' });
        planStore.createIndex('roadId', 'roadId');
        const inspStore = d.createObjectStore('inspections', { keyPath: 'id' });
        inspStore.createIndex('treeId', 'treeId');
        d.createObjectStore('orders', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function putAll<K extends StoreName>(store: K, items: Schema[K][]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all(items.map((it) => tx.store.put(it)));
  await tx.done;
}

export async function put<K extends StoreName>(store: K, item: Schema[K]): Promise<void> {
  const d = await db();
  await d.put(store, item);
}

export async function getAll<K extends StoreName>(store: K): Promise<Schema[K][]> {
  const d = await db();
  return (await d.getAll(store)) as Schema[K][];
}

export async function getById<K extends StoreName>(store: K, id: string): Promise<Schema[K] | undefined> {
  const d = await db();
  return (await d.get(store, id)) as Schema[K] | undefined;
}

export async function remove(store: StoreName, id: string): Promise<void> {
  const d = await db();
  await d.delete(store, id);
}

export async function getByIndex<K extends StoreName>(
  store: K,
  index: string,
  value: string,
): Promise<Schema[K][]> {
  const d = await db();
  return (await d.getAllFromIndex(store, index, value)) as Schema[K][];
}

export async function clearAll(): Promise<void> {
  const d = await db();
  const names = [...d.objectStoreNames] as StoreName[];
  const tx = d.transaction(names, 'readwrite');
  await Promise.all(names.map((n) => tx.objectStore(n).clear()));
  await tx.done;
}

export function uid(prefix = 'id'): string {
  // 时间戳 + 随机后缀,持久化层允许非确定性
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
