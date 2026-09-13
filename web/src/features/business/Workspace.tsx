import { useState } from 'react';
import type { BusinessContext } from '../../lib/businessApi';
import Dashboard from './Dashboard';
import UsersPage from '../settings/UsersPage';
import CompliancePage from '../compliance/CompliancePage';

type ReadyContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

export default function Workspace({
  context,
}: {
  context: ReadyContext;
}) {
  const [view, setView] = useState<
    'dashboard' | 'users' | 'compliance'
  >('dashboard');

  const canReadUsers = context.permissions.includes('users.read');

  const canReadCompliance = context.permissions.includes(
    'compliance.frameworks.read',
  );

  return (
    <div className="workspace">
      <nav className="workspace-nav" aria-label="Workspace">
        <button
          type="button"
          className={
            view === 'dashboard'
              ? 'nav-button selected'
              : 'nav-button'
          }
          aria-pressed={view === 'dashboard'}
          onClick={() => setView('dashboard')}
        >
          Dashboard
        </button>

        {canReadUsers && (
          <button
            type="button"
            className={
              view === 'users'
                ? 'nav-button selected'
                : 'nav-button'
            }
            aria-pressed={view === 'users'}
            onClick={() => setView('users')}
          >
            Settings — Users
          </button>
        )}

        {canReadCompliance && (
          <button
            type="button"
            className={
              view === 'compliance'
                ? 'nav-button selected'
                : 'nav-button'
            }
            aria-pressed={view === 'compliance'}
            onClick={() => setView('compliance')}
          >
            Compliance — Frameworks
          </button>
        )}
      </nav>

      {view === 'dashboard' && (
        <Dashboard context={context} />
      )}

      {view === 'users' && (
        canReadUsers ? (
          <UsersPage
            key={context.business.business_id}
            businessId={context.business.business_id}
            businessName={context.business.business_name}
          />
        ) : (
          <section className="panel">
            <h1>Access unavailable</h1>
            <p className="muted">
              You do not have permission to view business users.
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => setView('dashboard')}
            >
              Return to dashboard
            </button>
          </section>
        )
      )}

      {view === 'compliance' && (
        <CompliancePage
          key={context.business.business_id}
          businessId={context.business.business_id}
          permissions={context.permissions}
        />
      )}
    </div>
  );
}