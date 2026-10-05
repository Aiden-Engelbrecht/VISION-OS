import { useRef, useState } from 'react';

import {
  nerveConfiguredSchema,
  nerveRequest,
  nerveSettingsSchema,
} from '../../lib/nerveApi';

import { useNerveQuery } from './useNerveQuery';

function Loading() {
  return <p role="status">Loading…</p>;
}

export function SettingsTab({
  permissions,
}: {
  permissions: string[];
}) {
  const settings = useNerveQuery('/settings', nerveSettingsSchema);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const locked = useRef(false);

  const canManage =
    settings.data?.can_manage === true &&
    permissions.includes('nerve.manage');

  async function update(enabled: boolean) {
    if (locked.current || !canManage) return;

    locked.current = true;
    setBusy(true);
    setError(null);

    try {
      await nerveRequest('/settings', nerveConfiguredSchema, {
        method: 'PATCH',
        body: { enabled },
      });

      settings.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error('Could not update AI settings.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="nv-stack">
      <div className="nv-heading">
        <div>
          <h2>AI settings</h2>
          <p className="muted">
            Control whether THE NERVE may send authorised business context
            to the configured AI provider.
          </p>
        </div>

        <button
          type="button"
          className="secondary"
          disabled={busy || settings.loading}
          onClick={settings.reload}
        >
          Refresh setting
        </button>
      </div>

      {settings.loading && <Loading />}

      {settings.error && (
        <div className="nv-error" role="alert">
          <p>{settings.error.message}</p>
        </div>
      )}

      {error && (
        <div className="nv-error" role="alert">
          <p>{error.message}</p>
        </div>
      )}

      {settings.data && (
        <section className="nv-card">
          <h3>AI processing</h3>

          <p>
            Current state:{' '}
            <strong>
              {settings.data.enabled ? 'Enabled' : 'Disabled'}
            </strong>
          </p>

          <p className="muted">
            The business pulse can still be viewed while AI processing is
            disabled. AI questions and briefings require this setting to be
            enabled.
          </p>

          {canManage ? (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void update(!settings.data!.enabled)}
            >
              {busy
                ? 'Saving…'
                : settings.data.enabled
                  ? 'Disable AI processing'
                  : 'Enable AI processing'}
            </button>
          ) : (
            <p className="nv-note">
              Only an authorised Business Owner can change this setting.
            </p>
          )}
        </section>
      )}
    </div>
  );
}