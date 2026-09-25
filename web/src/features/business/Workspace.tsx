import { useState } from 'react';

import type {
  BusinessContext,
} from '../../lib/businessApi';

import Dashboard from './Dashboard';
import UsersPage from '../settings/UsersPage';
import AuditTrailPage from '../compliance/AuditTrailPage';

import ComplianceWorkspacePage from
  '../compliance-completion/ComplianceWorkspacePage';

import ManagedActionsPage from
  '../compliance-completion/ManagedActionsPage';

import NotificationsPage from
  '../compliance-completion/NotificationsPage';

import ProjectsPage from '../projects/ProjectsPage';
import CrmPage from '../crm/CrmPage';
import FinancePage from '../finance/FinancePage';
import ReportsPage from '../reports/ReportsPage';

import '../compliance-completion/completion.css';
import NervePage from '../nerve/NervePage';

type ReadyContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

type View =
  | 'dashboard'
  | 'users'
  | 'compliance'
  | 'actions'
  | 'audit'
  | 'notifications'
  | 'projects'
  | 'crm'
  | 'finance'
  | 'reports'
  | 'nerve';

export default function Workspace({
  context,
}: {
  context: ReadyContext;
}) {
  const [view, setView] =
    useState<View>('dashboard');

  const permissions = context.permissions;
  const businessId = context.business.business_id;
  const currentUserId = context.user.user_id;

  const canReadUsers =
    permissions.includes('users.read');

  const canReadCompliance =
    permissions.includes(
      'compliance.frameworks.read',
    );

  const canReadActions =
    permissions.includes(
      'corrective_actions.read',
    );

  const canReadAudit =
    permissions.includes('audit.read');

  const canReadNotifications =
    permissions.includes('notifications.read');

  const canReadProjects =
    permissions.includes('projects.read');

  const canReadCrm =
    permissions.includes('crm.read');

  const canReadFinance =
    permissions.includes('finance.read');

  const canReadReports =
    permissions.includes('reports.read');

  const navigation: {
    view: View;
    label: string;
    allowed: boolean;
  }[] = [
    {
      view: 'dashboard',
      label: 'Dashboard',
      allowed: true,
    },
    {
      view: 'compliance',
      label: 'Compliance',
      allowed: canReadCompliance,
    },
    {
      view: 'actions',
      label: 'Corrective actions',
      allowed: canReadActions,
    },
    {
      view: 'notifications',
      label: 'Notifications',
      allowed: canReadNotifications,
    },
    {
      view: 'audit',
      label: 'Audit trail',
      allowed: canReadAudit,
    },
    {
      view: 'users',
      label: 'Settings — Users',
      allowed: canReadUsers,
    },
    {
      view: 'projects',
      label: 'Projects & Tasks',
      allowed: canReadProjects,
    },
    {
      view: 'crm',
      label: 'CRM — Customers',
      allowed: canReadCrm,
    },
    {
      view: 'finance',
      label: 'Finance',
      allowed: canReadFinance,
    },
    {
      view: 'reports',
      label: 'Reports & Analytics',
      allowed: canReadReports,
    },
    {
      view: 'nerve',
      label: 'THE NERVE',
      allowed: permissions.includes('nerve.read'),
    },
  ];

  const allowed =
    navigation.find(
      (item) => item.view === view,
    )?.allowed ?? false;

  return (
    <div className="workspace">
      <nav
        className="workspace-nav"
        aria-label="Workspace"
      >
        {navigation
          .filter((item) => item.allowed)
          .map((item) => (
            <button
              key={item.view}
              type="button"
              className={
                view === item.view
                  ? 'nav-button selected'
                  : 'nav-button'
              }
              aria-pressed={view === item.view}
              onClick={() => setView(item.view)}
            >
              {item.label}
            </button>
          ))}
      </nav>

      {!allowed ? (
        <section className="panel">
          <h1>Access unavailable</h1>

          <button
            type="button"
            className="primary"
            onClick={() =>
              setView('dashboard')
            }
          >
            Return to dashboard
          </button>
        </section>
      ) : (
        <>
          {view === 'dashboard' && (
            <Dashboard context={context} />
          )}

          {view === 'users' && (
            <UsersPage
              key={businessId}
              businessId={businessId}
              businessName={
                context.business.business_name
              }
            />
          )}

          {view === 'compliance' && (
            <ComplianceWorkspacePage
              key={businessId}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          )}

          {view === 'actions' && (
            <ManagedActionsPage
              key={
                `${businessId}:${currentUserId}`
              }
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          )}

          {view === 'notifications' && (
            <NotificationsPage
              key={
                `${businessId}:${currentUserId}`
              }
              businessId={businessId}
              permissions={permissions}
              onOpenCompliance={
                canReadCompliance
                  ? () => setView('compliance')
                  : undefined
              }
              onOpenActions={
                canReadActions
                  ? () => setView('actions')
                  : undefined
              }
            />
          )}

          {view === 'audit' && (
            <AuditTrailPage
              key={businessId}
              businessId={businessId}
              permissions={permissions}
            />
          )}

          {view === 'projects' && (
            <ProjectsPage
              key={
                `${businessId}:${currentUserId}`
              }
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          )}

          {view === 'crm' && (
            <CrmPage
              key={businessId}
              businessId={businessId}
              businessName={
                context.business.business_name
              }
              permissions={permissions}
            />
          )}

          {view === 'finance' && (
            <FinancePage
              key={
                `${businessId}:${currentUserId}`
              }
              businessId={businessId}
              permissions={permissions}
            />
          )}

          {view === 'reports' && (
            <ReportsPage
              key={
                `${businessId}:${currentUserId}`
              }
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          )}

          {view === 'nerve' && (
            <NervePage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          )}
        </>
      )}
    </div>
  );
}