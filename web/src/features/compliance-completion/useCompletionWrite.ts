import { useRef, useState } from 'react';

import {
  CompletionApiError,
  messageOf,
} from '../../lib/complianceCompletionApi';

export function useCompletionWrite() {
  const lock = useRef(false);
  const blockedRef = useRef(false);

  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');

  async function run(task: () => Promise<void>) {
    if (lock.current || blockedRef.current) return;

    lock.current = true;
    setBusy(true);
    setError('');

    try {
      await task();
    } catch (cause) {
      setError(messageOf(cause));

      const mustRefresh = !(
        cause instanceof CompletionApiError &&
        cause.status === 400
      );

      if (mustRefresh) {
        blockedRef.current = true;
        setBlocked(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { run, busy, blocked, error };
}