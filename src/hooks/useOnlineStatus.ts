import { useState, useEffect } from 'react';
import { flushOfflineQueue, getOfflineQueueCount, subscribeOfflineQueueCount } from '../utils/offlineQueue.ts';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queuedCount, setQueuedCount] = useState(() => getOfflineQueueCount());

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue()
        .then(() => setQueuedCount(getOfflineQueueCount()))
        .catch(() => {});
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsub = subscribeOfflineQueueCount((count) => setQueuedCount(count));

    if (navigator.onLine && getOfflineQueueCount() > 0) {
      flushOfflineQueue()
        .then(() => setQueuedCount(getOfflineQueueCount()))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsub();
    };
  }, []);

  return { isOnline, queuedCount };
}
