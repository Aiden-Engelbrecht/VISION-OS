import { useRef, useState } from 'react';
import {
  errorMessage,
  ProjectApiError,
} from '../../lib/projectsApi';

export function useProjectWrite() {
  const lock = useRef(false);
  const blockedRef = useRef(false);

  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');

  async function run(work: () => Promise<void>) {
    if (lock.current || blockedRef.current) return;

    lock.current = true;
    setBusy(true);
    setError('');

    try {
      await work();
    } catch (caught) {
      setError(errorMessage(caught));

      if (!(caught instanceof ProjectApiError && caught.status === 400)) {
        blockedRef.current = true;
        setBlocked(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, blocked, error, run };
}