import {
  useEffect,
  useState,
} from 'react';

import type {
  ReactNode,
} from 'react';

import type * as z from 'zod';

import {
  Drawer,
} from '../../components/ui/Drawer';

import {
  errorMessage,
  label,
  pmRequest,
  ProjectApiError,
} from '../../lib/projectsApi';

import type {
  Pagination,
} from '../../lib/projectsApi';

import {
  useProjectWrite,
} from './useProjectWrite';

import './projectEditor.css';

type LoadState<T> =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      data: T;
    }
  | {
      kind: 'error';
      message: string;
    };

function RemoteAttempt<
  S extends z.ZodType
>({
  path,
  schema,
  children,
  retry,
}: {
  path: string;
  schema: S;
  children: (
    data: z.output<S>,
  ) => ReactNode;
  retry: () => void;
}) {
  const [
    state,
    setState,
  ] = useState<
    LoadState<z.output<S>>
  >({
    kind: 'loading',
  });

  useEffect(() => {
    const controller =
      new AbortController();

    void pmRequest(
      path,
      schema,
      {
        signal:
          controller.signal,
      },
    )
      .then((data) => {
        if (
          !controller.signal.aborted
        ) {
          setState({
            kind: 'ready',
            data,
          });
        }
      })
      .catch(
        (error: unknown) => {
          if (
            !controller.signal
              .aborted
          ) {
            setState({
              kind: 'error',
              message:
                errorMessage(error),
            });
          }
        },
      );

    return () => {
      controller.abort();
    };
  }, [path, schema]);

  if (
    state.kind === 'loading'
  ) {
    return (
      <p
        role="status"
        className="pm-notice"
      >
        Loading…
      </p>
    );
  }

  if (
    state.kind === 'error'
  ) {
    return (
      <div className="pm-panel">
        <p
          className="pm-notice pm-notice--danger"
          role="alert"
        >
          {state.message}
        </p>

        <button
          type="button"
          className="secondary"
          onClick={retry}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <>
      {children(state.data)}
    </>
  );
}

export function Remote<
  S extends z.ZodType
>({
  path,
  schema,
  children,
}: {
  path: string;
  schema: S;
  children: (
    data: z.output<S>,
  ) => ReactNode;
}) {
  const [
    attempt,
    setAttempt,
  ] = useState(0);

  return (
    <RemoteAttempt
      key={`${path}:${attempt}`}
      path={path}
      schema={schema}
      retry={() => {
        setAttempt(
          (value) =>
            value + 1,
        );
      }}
    >
      {children}
    </RemoteAttempt>
  );
}

export function Pager({
  pagination,
  onChange,
}: {
  pagination: Pagination;
  onChange: (
    offset: number,
  ) => void;
}) {
  const {
    total,
    offset,
    limit,
  } = pagination;

  return (
    <div className="pm-pager">
      <span className="muted">
        {total === 0 ||
        offset >= total
          ? `0 shown · ${total} total`
          : `${offset + 1}–${Math.min(
              offset + limit,
              total,
            )} of ${total}`}
      </span>

      <div className="pm-actions">
        <button
          type="button"
          className="secondary"
          disabled={offset === 0}
          onClick={() => {
            onChange(
              Math.max(
                0,
                offset - limit,
              ),
            );
          }}
        >
          Previous
        </button>

        <button
          type="button"
          className="secondary"
          disabled={
            offset + limit >=
              total ||
            offset + limit >
              1000000
          }
          onClick={() => {
            onChange(
              offset + limit,
            );
          }}
        >
          Next
        </button>
      </div>
    </div>
  );
}

type Filter = {
  name: string;
  label: string;
  options?:
    readonly string[];
  type?: 'text' | 'number';
};

export function Filters({
  fields,
  onApply,
}: {
  fields: Filter[];

  onApply: (
    filters: Record<
      string,
      string
    >,
  ) => void;
}) {
  return (
    <form
      className="pm-compact-filters"
      onSubmit={(event) => {
        event.preventDefault();

        const data =
          new FormData(
            event.currentTarget,
          );

        const values:
          Record<
            string,
            string
          > = {};

        for (
          const field
          of fields
        ) {
          const value =
            String(
              data.get(
                field.name,
              ) ?? '',
            ).trim();

          if (value) {
            values[field.name] =
              value;
          }
        }

        onApply(values);
      }}
    >
      {fields.map(
        (field) => {
          if (
            field.options
          ) {
            return (
              <select
                key={field.name}
                name={field.name}
                defaultValue=""
                aria-label={
                  field.label
                }
                title={
                  field.label
                }
              >
                <option value="">
                  {field.label}
                </option>

                {field.options.map(
                  (option) => (
                    <option
                      key={
                        option
                      }
                      value={
                        option
                      }
                    >
                      {label(
                        option,
                      )}
                    </option>
                  ),
                )}
              </select>
            );
          }

          return (
            <input
              key={field.name}
              name={field.name}
              type={
                field.type ??
                'text'
              }
              min={
                field.type ===
                'number'
                  ? 1
                  : undefined
              }
              step={
                field.type ===
                'number'
                  ? 1
                  : undefined
              }
              maxLength={200}
              placeholder={
                field.label
              }
              aria-label={
                field.label
              }
              title={
                field.label
              }
            />
          );
        },
      )}

      <button
        type="submit"
        className="pm-filter-button pm-filter-button--apply"
      >
        Apply
      </button>

      <button
        type="button"
        className="pm-filter-button"
        onClick={(event) => {
          event.currentTarget
            .form?.reset();

          onApply({});
        }}
      >
        Clear
      </button>
    </form>
  );
}

export function WriteFeedback({
  write,
  onReload,
}: {
  write: ReturnType<
    typeof useProjectWrite
  >;
  onReload: () => void;
}) {
  return (
    <>
      {write.error ? (
        <p
          className="pm-notice pm-notice--danger"
          role="alert"
        >
          {write.error}
        </p>
      ) : null}

      {write.blocked ? (
        <div className="pm-notice">
          <p>
            Refresh and check the saved
            record before trying again.
            A failed response does not
            always mean nothing was saved.
          </p>

          <button
            type="button"
            className="secondary"
            onClick={onReload}
          >
            Reload saved data
          </button>
        </div>
      ) : null}
    </>
  );
}

function editorSubtitle(
  title: string,
): string {
  const lowerTitle =
    title.toLowerCase();

  if (
    lowerTitle.includes('task')
  ) {
    return 'Define the work, dates and person responsible.';
  }

  if (
    lowerTitle.includes('project')
  ) {
    return 'Record the project details and where the work originated.';
  }

  return 'Complete the details below and save when ready.';
}

export function Modal({
  title,
  children,
  onClose,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  locked?: boolean;
}) {
  return (
    <Drawer
      open
      title={title}
      subtitle={editorSubtitle(
        title,
      )}
      size="wide"
      locked={locked}
      onClose={onClose}
    >
      <div className="pm pm-project-editor">
        {children}
      </div>
    </Drawer>
  );
}

export type Field = {
  name: string;
  label: string;

  type?:
    | 'text'
    | 'textarea'
    | 'number'
    | 'date'
    | 'datetime-local'
    | 'select';

  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  step?: number;

  options?:
    readonly string[];
};

export function WriteForm({
  title,
  path,
  method,
  schema,
  fields,
  initial = {},
  fixed = {},
  extra,
  onSaved,
  onClose,
  onReload,
}: {
  title: string;
  path: string;

  method:
    | 'POST'
    | 'PATCH';

  schema: z.ZodType;
  fields: Field[];

  initial?: Record<
    string,
    | string
    | number
    | boolean
    | null
    | undefined
  >;

  fixed?: Record<
    string,
    unknown
  >;

  extra?: ReactNode;

  onSaved: () => void;
  onClose: () => void;
  onReload: () => void;
}) {
  const write =
    useProjectWrite();

  return (
    <Modal
      title={title}
      onClose={onClose}
      locked={write.busy}
    >
      <form
        className="pm-project-editor__form"
        onSubmit={(event) => {
          event.preventDefault();

          const data =
            new FormData(
              event.currentTarget,
            );

          void write.run(
            async () => {
              const body:
                Record<
                  string,
                  unknown
                > = {
                  ...fixed,
                };

              for (
                const field
                of fields
              ) {
                const raw =
                  String(
                    data.get(
                      field.name,
                    ) ?? '',
                  ).trim();

                if (
                  !raw &&
                  !field.required
                ) {
                  body[
                    field.name
                  ] = null;
                } else if (
                  field.type ===
                  'number'
                ) {
                  body[
                    field.name
                  ] =
                    Number(raw);
                } else if (
                  field.type ===
                  'datetime-local'
                ) {
                  const date =
                    new Date(raw);

                  if (
                    !Number.isFinite(
                      date.getTime(),
                    )
                  ) {
                    throw new ProjectApiError(
                      400,
                      `Enter a valid ${field.label.toLowerCase()}.`,
                    );
                  }

                  body[
                    field.name
                  ] =
                    date.toISOString();
                } else {
                  body[
                    field.name
                  ] = raw;
                }
              }

              await pmRequest(
                path,
                schema,
                {
                  method,
                  body,
                },
              );

              onSaved();
            },
          );
        }}
      >
        <fieldset
          className="pm-project-editor__fieldset"
          disabled={
            write.busy ||
            write.blocked
          }
        >
          <section className="pm-project-editor__section">
            <div className="pm-project-editor__section-heading">
              <h3>
                Details
              </h3>

              <p>
                Enter the core information
                for this record.
              </p>
            </div>

            <div className="pm-project-editor__fields">
              {fields.map(
                (field) => (
                  <label
                    key={
                      field.name
                    }
                    className="pm-project-editor__field"
                  >
                    <span className="pm-project-editor__label">
                      {field.label}

                      {field.required ? (
                        <span
                          className="pm-project-editor__required"
                          aria-hidden="true"
                        >
                          *
                        </span>
                      ) : null}
                    </span>

                    {field.type ===
                    'textarea' ? (
                      <textarea
                        name={
                          field.name
                        }
                        defaultValue={String(
                          initial[
                            field.name
                          ] ?? '',
                        )}
                        required={
                          field.required
                        }
                        aria-required={
                          field.required
                        }
                        maxLength={
                          field.maxLength ??
                          10000
                        }
                        rows={4}
                      />
                    ) : field.type ===
                      'select' ? (
                      <select
                        name={
                          field.name
                        }
                        defaultValue={String(
                          initial[
                            field.name
                          ] ?? '',
                        )}
                        required={
                          field.required
                        }
                        aria-required={
                          field.required
                        }
                      >
                        <option value="">
                          Select…
                        </option>

                        {field.options?.map(
                          (
                            option,
                          ) => (
                            <option
                              key={
                                option
                              }
                              value={
                                option
                              }
                            >
                              {label(
                                option,
                              )}
                            </option>
                          ),
                        )}
                      </select>
                    ) : (
                      <input
                        name={
                          field.name
                        }
                        type={
                          field.type ??
                          'text'
                        }
                        defaultValue={String(
                          initial[
                            field.name
                          ] ?? '',
                        )}
                        required={
                          field.required
                        }
                        aria-required={
                          field.required
                        }
                        maxLength={
                          field.maxLength ??
                          200
                        }
                        min={
                          field.type ===
                          'date'
                            ? '1900-01-01'
                            : field.min
                        }
                        max={
                          field.type ===
                          'date'
                            ? '9999-12-31'
                            : field.max
                        }
                        step={
                          field.type ===
                          'number'
                            ? field.step ??
                              1
                            : undefined
                        }
                      />
                    )}
                  </label>
                ),
              )}
            </div>
          </section>

          {extra ? (
            <section className="pm-project-editor__extra">
              {extra}
            </section>
          ) : null}

          <WriteFeedback
            write={write}
            onReload={onReload}
          />

          <div className="pm-project-editor__actions">
            <button
              type="button"
              className="secondary"
              disabled={write.busy}
              onClick={onClose}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="primary"
            >
              {write.busy
                ? 'Saving…'
                : 'Save'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

export function Stamp({
  value,
}: {
  value: string | null;
}) {
  return value ? (
    <time dateTime={value}>
      {new Date(
        value,
      ).toLocaleString()}
    </time>
  ) : (
    <>—</>
  );
}

export function Stats({
  values,
}: {
  values: Record<
    string,
    number
  >;
}) {
  return (
    <div className="pm-stats">
      {Object.entries(
        values,
      ).map(
        ([
          name,
          value,
        ]) => (
          <div
            className="pm-stat"
            key={name}
          >
            <span className="muted">
              {label(name)}
            </span>

            <strong>
              {value}
            </strong>
          </div>
        ),
      )}
    </div>
  );
}