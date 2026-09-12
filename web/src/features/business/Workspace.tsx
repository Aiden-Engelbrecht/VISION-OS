import { useState } from 'react';
import type { BusinessContext } from '../../lib/businessApi';
import Dashboard from './Dashboard';
import CompliancePage from '../compliance/CompliancePage';

type ReadyBusinessContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

type Props = {
  context: ReadyBusinessContext;
};

export default function Workspace({ context }: Props) {
  const [view, setView] = useState<'dashboard' | 'compliance'>(
    'dashboard',
  );

  const canReadCompliance = context.permissions.includes(
    'compliance.frameworks.read',
  );

  return (
    <div className="business-workspace">
      <nav className="workspace-nav" aria-label="Workspace navigation">
        <button
          type="button"
          className={view === 'dashboard' ? 'primary' : 'secondary'}
          aria-current={view === 'dashboard' ? 'page' : undefined}
          onClick={() => setView('dashboard')}
        >
          Dashboard
        </button>

        {canReadCompliance && (
          <button
            type="button"
            className={view === 'compliance' ? 'primary' : 'secondary'}
            aria-current={view === 'compliance' ? 'page' : undefined}
            onClick={() => setView('compliance')}
          >
            Compliance — Frameworks
          </button>
        )}
      </nav>

      {view === 'dashboard' && <Dashboard context={context} />}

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