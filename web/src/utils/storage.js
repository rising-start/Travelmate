function getStore(kind) {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStorage(kind, key, fallback = null) {
  try {
    const value = getStore(kind)?.getItem(key);
    return value === null || value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

export function writeStorage(kind, key, value) {
  try {
    getStore(kind)?.setItem(key, value);
  } catch {
    // 存储不可用时静默降级
  }
}

export function removeStorage(kind, key) {
  try {
    getStore(kind)?.removeItem(key);
  } catch {
    // 存储不可用时静默降级
  }
}
