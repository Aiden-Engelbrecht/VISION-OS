import { useEffect, useState } from 'react';

import type { ReactNode } from 'react';
import type * as z from 'zod';

import {
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Pagination,
} from '../../lib/complianceCompletionApi';

type LoadState<T> =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: T };

type RemoteProps<S extends z.ZodType> = {
  path: string;
  schema: S;
  children: (data: z.output<S>) => ReactNode;
};

function RemoteAttempt<S extends z.ZodType>({
  path,
  schema,
  children,
  onRetry,
}: RemoteProps<S> & { onRetry: () => void }) {
  const [state, setState] = useState<
    LoadState<z.output<S>>
  >({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    send(path, schema, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: messageOf(error),
          });
        }
      });

    return () => controller.abort();
  }, [path, schema]);

  if (state.kind === 'loading') {
    return (
      <section className="cx-panel" role="status">
        Loading…
      </section>
    );
  }

  if (state.kind === 'error') {
    return (
      <section className="cx-panel">
        <p className="error" role="alert">
          {state.message}
        </p>

        <button
          type="button"
          className="secondary"
          onClick={onRetry}
        >
          Try again
        </button>
      </section>
    );
  }

  return <>{children(state.data)}</>;
}

export function Remote<S extends z.ZodType>(
  props: RemoteProps<S>,
) {
  const [attempt, setAttempt] = useState(0);

  return (
    <RemoteAttempt
      key={`${props.path}:${attempt}`}
      {...props}
      onRetry={() => setAttempt((value) => value + 1)}
    />
  );
}

export function Pager({
  pagination,
  onPage,
}: {
  pagination: Pagination;
  onPage: (offset: number) => void;
}) {
  const { limit, offset, total } = pagination;

  return (
    <div className="cx-pager">
      <p className="muted">
        {total === 0
          ? 'No matching records'
          : offset >= total
            ? `${total} records; no records on this page`
            : `${offset + 1}–${Math.min(offset + limit, total)} of ${total}`}
      </p>

      <div className="cx-buttons">
        <button
          type="button"
          className="secondary"
          disabled={offset === 0}
          onClick={() => onPage(Math.max(0, offset - limit))}
        >
          Previous
        </button>

        <button
          type="button"
          className="secondary"
          disabled={
            offset + limit >= total ||
            offset + limit > 1000000
          }
          onClick={() => onPage(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export type FilterField = {
  name: string;
  label: string;
  type?: 'text' | 'number';
  options?: { value: string; label: string }[];
};

export function FilterBar({
  fields,
  onApply,
}: {
  fields: FilterField[];
  onApply: (values: Record<string, string>) => void;
}) {
  return (
    <form
      className="cx-filters"
      onSubmit={(event) => {
        event.preventDefault();

        const data = new FormData(event.currentTarget);
        const values: Record<string, string> = {};

        for (const field of fields) {
          values[field.name] =
            String(data.get(field.name) ?? '').trim();
        }

        onApply(values);
      }}
    >
      {fields.map((field) => (
        <label key={field.name}>
          {field.label}

          {field.options ? (
            <select name={field.name} defaultValue="">
              <option value="">All</option>

              {field.options.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={field.name}
              type={field.type ?? 'text'}
              min={field.type === 'number' ? 1 : undefined}
              step={field.type === 'number' ? 1 : undefined}
              maxLength={200}
            />
          )}
        </label>
      ))}

      <div className="cx-buttons">
        <button className="primary" type="submit">
          Apply
        </button>

        <button
          className="secondary"
          type="button"
          onClick={(event) => {
            event.currentTarget.form?.reset();
            onApply({});
          }}
        >
          Clear
        </button>
      </div>
    </form>
  );
}

export function Time({
  value,
}: {
  value: string | null;
}) {
  if (!value) return <span>—</span>;

  return (
    <time dateTime={value}>
      {new Date(value).toLocaleString()}
    </time>
  );
}

export function AccessUnavailable() {
  return (
    <section className="cx-panel">
      <h1>Access unavailable</h1>
      <p>You do not have permission to view this section.</p>
    </section>
  );
}