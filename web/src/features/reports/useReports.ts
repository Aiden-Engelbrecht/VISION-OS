import {
  useEffect,
  useRef,
  useState,
} from 'react';

import type { z } from 'zod';

import {
  downloadSavedReport,
  reportsRequest,
} from '../../lib/reportsApi';

type State<T> =
  | {
      kind: 'loading';
      key: string;
    }
  | {
      kind: 'error';
      key: string;
      message: string;
    }
  | {
      kind: 'ready';
      key: string;
      data: T;
    };

export function useReportQuery<T>(
  path: string | null,
  schema: z.ZodType<T>,
  businessId: number,
  version = 0,
) {
  const [attempt, setAttempt] = useState(0);

  const key =
    `${businessId}:${path}:${version}:${attempt}`;

  const [state, setState] = useState<State<T>>({
    kind: 'loading',
    key,
  });

  useEffect(() => {
    if (path === null) return;

    const controller = new AbortController();

    reportsRequest(
      path,
      schema,
      businessId,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            key,
            data,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            key,
            message:
              error instanceof Error
                ? error.message
                : 'Could not load reports.',
          });
        }
      });

    return () => controller.abort();
  }, [path, schema, businessId, key]);

  const current: State<T> =
    state.key === key
      ? state
      : { kind: 'loading', key };

  return {
    state: current,

    reload: () =>
      setAttempt((value) => value + 1),
  };
}

export function useReportDownload() {
  const controller =
    useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    return () => controller.current?.abort();
  }, []);

  async function download(
    id: number,
    format: 'csv' | 'pdf',
  ) {
    if (controller.current) return;

    const active = new AbortController();

    controller.current = active;
    setBusy(true);
    setMessage('');

    try {
      await downloadSavedReport(
        id,
        format,
        active.signal,
      );

      if (!active.signal.aborted) {
        setMessage(
          'Download sent to your browser.',
        );
      }
    } catch (error) {
      if (!active.signal.aborted) {
        setMessage(
          error instanceof Error
            ? error.message
            : 'Download failed.',
        );
      }
    } finally {
      if (controller.current === active) {
        controller.current = null;
      }

      if (!active.signal.aborted) {
        setBusy(false);
      }
    }
  }

  return {
    busy,
    message,
    download,
  };
}