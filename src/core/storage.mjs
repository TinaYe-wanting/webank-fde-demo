export const STORAGE_VERSION = 1;

export function browserStorage() {
  return {
    getItem(key) { return globalThis.localStorage.getItem(key); },
    setItem(key, value) { globalThis.localStorage.setItem(key, value); },
    removeItem(key) { globalThis.localStorage.removeItem(key); },
  };
}

export function storageKey(caseId) {
  return `webank-fde-demo:case:${caseId}`;
}

export function readSavedCase(storage, key, versions) {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return { status: 'missing' };
    const saved = JSON.parse(raw);
    if (!saved || Object.entries(versions).some(([name, value]) => saved[name] !== value)) {
      return { status: 'incompatible', message: '存档版本与当前规则或模拟工单不一致，请确认后重开此工单。' };
    }
    return { status: 'restored', state: saved.state };
  } catch {
    return { status: 'error', message: '无法读取演练存档。请检查浏览器存储权限或确认后重开此工单。' };
  }
}

export function writeSavedCase(storage, key, versions, state) {
  try {
    storage.setItem(key, JSON.stringify({ ...versions, state }));
    return { status: 'saved' };
  } catch {
    return { status: 'error', message: '无法保存演练进度。当前页面仍可操作，请检查浏览器存储权限。' };
  }
}
