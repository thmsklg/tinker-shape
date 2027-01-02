import type { Project } from '../document/types';

/** The app's name before, as in SETTINGS_KEY. Under another one, designs that are already there would be gone. */
const DATABASE = 'tinker-shape';
const STORE = 'projects';

let database: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const saveProject = (project: Project) => run('readwrite', (s) => s.put(project));
export const deleteProject = (id: string) => run('readwrite', (s) => s.delete(id));
export const getProject = (id: string) =>
  run('readonly', (s) => s.get(id)) as Promise<Project | undefined>;
export const listProjects = async (): Promise<Project[]> =>
  ((await run('readonly', (s) => s.getAll())) as Project[]).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );

const SETTINGS_KEY = 'tinker-shape-settings';

export const loadSettings = async (): Promise<unknown> =>
  JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
export const saveSettings = async (settings: object): Promise<void> =>
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
