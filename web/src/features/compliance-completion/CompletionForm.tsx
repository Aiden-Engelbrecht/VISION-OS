import type { ReactNode } from 'react';
import type * as z from 'zod';

import {
  send,
} from '../../lib/complianceCompletionApi';

import {
  useCompletionWrite,
} from './useCompletionWrite';

export type Field = {
  name: string;
  label: string;

  type?:
    | 'text'
    | 'textarea'
    | 'date'
    | 'number'
    | 'boolean'
    | 'select';

  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;

  options?: {
    value: string;
    label: string;
  }[];
};

type Props = {
  title: string;
  path: string;
  method: 'POST' | 'PATCH' | 'PUT';
  schema: z.ZodType;
  fields: Field[];

  initial?: Record<
    string,
    string | number | boolean | null
  >;

  fixed?: Record<string, unknown>;
  extra?: ReactNode;

  onSaved: () => void;
  onCancel?: () => void;
  onReload: () => void;
};

export default function CompletionForm({
  title,
  path,
  method,
  schema,
  fields,
  initial = {},
  fixed = {},
  extra,
  onSaved,
  onCancel,
  onReload,
}: Props) {
  const { run, busy, blocked, error } =
    useCompletionWrite();

  return (
    <section className="cx-panel">
      <h2>{title}</h2>

      <form
        onSubmit={(event) => {
          event.preventDefault();

          const data = new FormData(event.currentTarget);
          const body: Record<string, unknown> = { ...fixed };

          for (const field of fields) {
            const raw = String(
              data.get(field.name) ?? '',
            ).trim();

            body[field.name] =
              field.type === 'boolean'
                ? raw === 'true'
                : field.type === 'number'
                  ? raw === '' ? null : Number(raw)
                  : raw === '' && !field.required
                    ? null
                    : raw;
          }

          void run(async () => {
            await send(path, schema, {
              method,
              body,
            });

            onSaved();
          });
        }}
      >
        <fieldset disabled={busy || blocked}>
          <div className="cx-form-grid">
            {fields.map((field) => {
              const value = String(
                initial[field.name] ?? '',
              );

              return (
                <label key={field.name}>
                  {field.label}
                  {field.required ? ' *' : ''}

                  {field.type === 'textarea' ? (
                    <textarea
                      name={field.name}
                      defaultValue={value}
                      required={field.required}
                      maxLength={field.maxLength}
                      rows={4}
                    />
                  ) : field.type === 'boolean' ? (
                    <select
                      name={field.name}
                      defaultValue={value || 'false'}
                    >
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  ) : field.type === 'select' ? (
                    <select
                      name={field.name}
                      defaultValue={value}
                      required={field.required}
                    >
                      <option value="">Choose…</option>

                      {field.options?.map((option) => (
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
                      defaultValue={value}
                      required={field.required}
                      maxLength={field.maxLength}
                      min={
                        field.type === 'date'
                          ? '1900-01-01'
                          : field.min
                      }
                      max={
                        field.type === 'date'
                          ? '9999-12-31'
                          : field.max
                      }
                      step={
                        field.type === 'number'
                          ? 1
                          : undefined
                      }
                    />
                  )}
                </label>
              );
            })}
          </div>

          {extra}
        </fieldset>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {blocked && (
          <p className="muted">
            Refresh to check the latest saved data before
            making another change. Your current input
            remains visible until you close or reload.
          </p>
        )}

        <div className="cx-buttons">
          <button
            type="submit"
            className="primary"
            disabled={busy || blocked}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>

          {onCancel && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={onCancel}
            >
              Cancel
            </button>
          )}

          {blocked && (
            <button
              type="button"
              className="secondary"
              onClick={onReload}
            >
              Close and reload
            </button>
          )}
        </div>
      </form>
    </section>
  );
}