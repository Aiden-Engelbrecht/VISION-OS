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
    if (locked.current || !canManage) {
      return;
    }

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
    <div className="nv-settings">
      <div className="nv-settings__toolbar">
        <button
          type="button"
          className="secondary"
          disabled={busy || settings.loading}
          onClick={settings.reload}
        >
          Refresh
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
        <section className="nv-settings__card">
          <div className="nv-settings__card-main">
            <div className="nv-settings__icon" aria-hidden="true">
              ✦
            </div>

            <div>
              <div className="nv-settings__title-row">
                <h2>AI processing</h2>

                <span
                  className={`nv-settings__status ${
                    settings.data.enabled
                      ? 'nv-settings__status--enabled'
                      : 'nv-settings__status--disabled'
                  }`}
                >
                  <span aria-hidden="true" />
                  {settings.data.enabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>

              <p>
                Allow THE NERVE to analyse business records you are
                authorised to access.
              </p>
            </div>
          </div>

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