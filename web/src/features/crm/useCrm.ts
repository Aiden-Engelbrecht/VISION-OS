import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { z } from 'zod';

import {
  CrmError,
  crmRequest,
} from '../../lib/crmApi';

type QueryState<T> = {
  key: string;
  data: T | null;
  error: string;
};

export function useCrmQuery<T>(
  businessId: number,
  path: string | null,
  schema: z.ZodType<T>,
) {
  const [attempt, setAttempt] = useState(0);

  const [state, setState] = useState<QueryState<T>>({
    key: '',
    data: null,
    error: '',
  });

  const key = JSON.stringify([
    businessId,
    path,
    attempt,
  ]);

  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (path === null) return;

    const controller = new AbortController();

    void crmRequest(
      businessId,
      path,
      schema,
      { signal: controller.signal },
    ).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({
            key,
            data,
            error: '',
          });
        }
      },

      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            key,
            data: null,
            error:
              error instanceof Error
                ? error.message
                : 'Could not load CRM.',
          });
        }
      },
    );

    return () => controller.abort();
  }, [businessId, path, schema, key]);

  const current = state.key === key;

  return {
    data: current ? state.data : null,
    error: current ? state.error : '',
    loading: path !== null && !current,
    reload,
  };
}

export function useCrmMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);

  const locked = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  async function run<T>(
    work: () => Promise<T>,
    onSuccess: (data: T) => void,
  ): Promise<void> {
    if (locked.current || blocked) return;

    locked.current = true;
    setBusy(true);
    setError('');

    try {
      const data = await work();

      if (mounted.current) {
        onSuccess(data);
      }
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'The change could not be completed.',
        );

        // Validation errors can be corrected in the form.
        // Other failures require reloading saved state first.
        setBlocked(
          !(cause instanceof CrmError) ||
          cause.status !== 400,
        );
      }
    } finally {
      locked.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  return {
    busy,
    error,
    blocked,
    run,
  };
}