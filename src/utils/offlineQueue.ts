// Logic 92: Offline Queued Actions Sync Engine

export interface QueuedOfflineAction {
  id: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body?: Record<string, unknown>;
  label: string;
  createdAt: string;
}

const OFFLINE_QUEUE_KEY = 'raone_offline_action_queue_v1';
const QUEUE_CHANGED_EVENT = 'raone-offline-queue-changed';

function readQueue(): QueuedOfflineAction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedOfflineAction[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(-50)));
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGED_EVENT, { detail: { count: items.length } }));
  } catch {
    // ignore storage quota errors
  }
}

export function getOfflineQueueCount(): number {
  return readQueue().length;
}

export function enqueueOfflineAction(action: Omit<QueuedOfflineAction, 'id' | 'createdAt'>): void {
  const cur = readQueue();
  cur.push({
    ...action,
    id: `oq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  });
  writeQueue(cur);
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, remaining: readQueue().length };
  }
  const queue = readQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const failed: QueuedOfflineAction[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      const res = await fetch(item.endpoint, {
        method: item.method,
        headers: item.body ? { 'Content-Type': 'application/json' } : undefined,
        body: item.body ? JSON.stringify(item.body) : undefined,
      });
      if (res.ok) {
        synced++;
      } else if (res.status >= 500) {
        failed.push(item);
      }
    } catch {
      failed.push(item);
    }
  }

  writeQueue(failed);
  return { synced, remaining: failed.length };
}

export function subscribeOfflineQueueCount(cb: (count: number) => void): () => void {
  const handler = () => cb(getOfflineQueueCount());
  window.addEventListener(QUEUE_CHANGED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(QUEUE_CHANGED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
