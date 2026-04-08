const DB_NAME = "daily-log-db";
const DB_VERSION = 1;
const STORE_NAME = "mood_entries";

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("当前环境不支持 IndexedDB。"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "entry_date" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("数据库打开失败。"));
  });
}

function runTransaction(mode, executor) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);
        const result = executor(store);

        transaction.oncomplete = async () => {
          db.close();
          try {
            resolve(await result);
          } catch (error) {
            reject(error);
          }
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error || new Error("数据库操作失败。"));
        };
        transaction.onabort = () => {
          db.close();
          reject(transaction.error || new Error("数据库操作已中止。"));
        };
      }),
  );
}

export function getAllEntriesFromDb() {
  return runTransaction("readonly", (store) => {
    const request = store.getAll();
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error("读取记录失败。"));
    });
  });
}

export function saveEntryToDb(dateKey, entry) {
  return runTransaction("readwrite", (store) => {
    store.put({
      entry_date: dateKey,
      mood: entry.mood,
      note: entry.note || "",
      tags: entry.tags || [],
      updatedAt: entry.updatedAt || new Date().toISOString(),
    });
    return Promise.resolve(true);
  });
}

export function replaceEntriesInDb(entries) {
  return runTransaction("readwrite", (store) => {
    store.clear();
    Object.entries(entries).forEach(([dateKey, entry]) => {
      store.put({
        entry_date: dateKey,
        mood: entry.mood,
        note: entry.note || "",
        tags: entry.tags || [],
        updatedAt: entry.updatedAt || new Date().toISOString(),
      });
    });
    return Promise.resolve(true);
  });
}

export function deleteEntryFromDb(dateKey) {
  return runTransaction("readwrite", (store) => {
    store.delete(dateKey);
    return Promise.resolve(true);
  });
}
