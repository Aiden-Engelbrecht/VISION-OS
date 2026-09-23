import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import type { z } from 'zod';
import { nerveRequest } from '../../lib/nerveApi';

type QueryState<T> = {
  key: string;
  data: T | null;
  error: Error | null;
};

export function useNerveQuery<T>(
  path: string | null,
  schema: z.ZodType<T>,
) {
  const [revision, setRevision] = useState(0);

  const [state, setState] = useState<QueryState<T>>({
    key: '',
    data: null,
    error: null,
  });

  const key = `${path ?? ''}:${revision}`;

  useEffect(() => {
    if (path === null) return;

    const controller = new AbortController();
    let active = true;

    void nerveRequest(path, schema, {
      signal: controller.signal,
    }).then(
      (data) => {
        if (active) {
          setState({
            key,
            data,
            error: null,
          });
        }
      },
      (error: unknown) => {
        if (active) {
          setState({
            key,
            data: null,
            error: error instanceof Error
              ? error
              : new Error('Could not load this information.'),
          });
        }
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [path, schema, key]);

  const reload = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  const current = state.key === key;

  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: path !== null && !current,
    reload,
  };
}