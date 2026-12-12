// 無痕模式相容儲存層：記憶體 (Memory) + IndexedDB + Cookie 多層降級，完全不強制依賴 localStorage

const DB_NAME = "food-map-v17-db";
const STORE_NAME = "kv";
const COOKIE_PREFIX = "fm17_";

// 記憶體備援儲存區（即使 IndexedDB 與 Cookie 在極端無痕設定下全被阻擋也能運作）
const memoryStore = new Map<string, string>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readCookie(key: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    const target = `${COOKIE_PREFIX}${encodeURIComponent(key)}=`;
    const parts = document.cookie.split("; ");
    for (const part of parts) {
      if (part.startsWith(target)) {
        return decodeURIComponent(part.slice(target.length));
      }
    }
  } catch {
    // 忽略 Cookie 存取失敗
  }
  return null;
}

function writeCookie(key: string, val: string): void {
  if (typeof document === "undefined") return;
  try {
    // Cookie 僅寫入小型設定值，避免超出 4KB 上限
    if (val.length > 3500) return;
    document.cookie = `${COOKIE_PREFIX}${encodeURIComponent(key)}=${encodeURIComponent(val)}; path=/; max-age=2592000; SameSite=Lax`;
  } catch {
    // 無痕或受限環境下安全略過
  }
}

export async function safeGetItem<T>(key: string, fallback: T): Promise<T> {
  if (memoryStore.has(key)) {
    try {
      return JSON.parse(memoryStore.get(key)!) as T;
    } catch {
      return fallback;
    }
  }

  const db = await openDb();
  if (db) {
    const idbVal = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbVal !== null) {
      memoryStore.set(key, idbVal);
      try {
        return JSON.parse(idbVal) as T;
      } catch {
        return fallback;
      }
    }
  }

  const cookieVal = readCookie(key);
  if (cookieVal !== null) {
    memoryStore.set(key, cookieVal);
    try {
      return JSON.parse(cookieVal) as T;
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export async function safeSetItem<T>(key: string, value: T): Promise<void> {
  const serialized = JSON.stringify(value);
  memoryStore.set(key, serialized);

  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.put(serialized, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  writeCookie(key, serialized);
}

// 偵測是否可能處於無痕／私密瀏覽模式（僅作介面提示，不影響任何功能）
export async function detectIncognitoLikely(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return false;
  }
  try {
    const { quota } = await navigator.storage.estimate();
    // Chrome / Edge 無痕模式通常配額顯著低於一般模式（常見 < 300MB）
    if (typeof quota === "number" && quota > 0 && quota < 300 * 1024 * 1024) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}
