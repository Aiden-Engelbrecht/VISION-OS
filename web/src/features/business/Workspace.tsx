import { useState } from 'react';
import type { BusinessContext } from '../../lib/businessApi';
import Dashboard from './Dashboard';
import UsersPage from '../settings/UsersPage';
import CompliancePage from '../compliance/CompliancePage';
import CorrectiveActionsPage from '../compliance/CorrectiveActionsPage';
import AuditTrailPage from '../compliance/AuditTrailPage';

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
    'dashboard' | 'users' | 'compliance' | 'actions' | 'audit'
  >('dashboard');

  const canReadUsers = context.permissions.includes('users.read');

  const canReadCompliance = context.permissions.includes(
    'compliance.frameworks.read',
  );

  const canReadActions = context.permissions.includes(
    'corrective_actions.read',
  );

  const canReadAudit = context.permissions.includes('audit.read');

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

        {canReadActions && (
          <button
            type="button"
            className={
              view === 'actions'
                ? 'nav-button selected'
                : 'nav-button'
              }
              aria-pressed={view === 'actions'}
              onClick={() => setView('actions')}
            >
              Corrective Actions
            </button>
          )}

          {canReadAudit && (
            <button
              type="button"
              className={
                view === 'audit'
                  ? 'nav-button selected'
                  : 'nav-button'
              }
              aria-pressed={view === 'audit'}
              onClick={() => setView('audit')}
            >
              Audit Trail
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

      {view === 'actions' && (
        <CorrectiveActionsPage
          key={`${context.business.business_id}:${context.user.user_id}`}
          businessId={context.business.business_id}
          currentUserId={context.user.user_id}
          permissions={context.permissions}
        />
      )}

      {view === 'audit' && (
        <AuditTrailPage
          key={context.business.business_id}
          businessId={context.business.business_id}
          permissions={context.permissions}
        />
      )}

    </div>
  );
}