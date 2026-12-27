interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const memoryStore = new Map<string, CacheEntry<unknown>>();

function buildKey(clinicId: number | string | null | undefined, viewKey: string): string {
  return `${clinicId ?? 'global'}::${viewKey}`;
}

export function getViewCache<T>(
  clinicId: number | string | null | undefined,
  viewKey: string,
  maxAgeMs = 5 * 60 * 1000
): T | null {
  if (clinicId === null || clinicId === undefined) return null;
  const entry = memoryStore.get(buildKey(clinicId, viewKey));
  if (!entry) return null;
  if (Date.now() - entry.timestamp > maxAgeMs) {
    memoryStore.delete(buildKey(clinicId, viewKey));
    return null;
  }
  return entry.data as T;
}

export function setViewCache<T>(
  clinicId: number | string | null | undefined,
  viewKey: string,
  data: T
): void {
  if (clinicId === null || clinicId === undefined) return;
  memoryStore.set(buildKey(clinicId, viewKey), {
    data,
    timestamp: Date.now(),
  });
}

export function clearViewCache(clinicId?: number | string | null): void {
  if (clinicId === undefined || clinicId === null) {
    memoryStore.clear();
    return;
  }
  const prefix = `${clinicId}::`;
  for (const key of memoryStore.keys()) {
    if (key.startsWith(prefix)) {
      memoryStore.delete(key);
    }
  }
}
