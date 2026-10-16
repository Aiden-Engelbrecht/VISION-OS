import type { ReactNode } from 'react';
import {
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';

import type { BusinessContext } from '../lib/businessApi';

import Dashboard from '../features/business/Dashboard';
import ProjectsPage from '../features/projects/ProjectsPage';
import CrmPage from '../features/crm/CrmPage';
import FinancePage from '../features/finance/FinancePage';
import ReportsPage from '../features/reports/ReportsPage';
import NervePage from '../features/nerve/NervePage';
import AuditTrailPage from '../features/compliance/AuditTrailPage';
import SettingsPage from '../features/settings/SettingsPage';
import TeamWorkPage from '../features/team-work/TeamWorkPage';

import { ComplianceLayout } from
  '../features/compliance/ComplianceLayout';

import { OverviewPage } from
  '../features/compliance/OverviewPage';

import { FrameworksPage } from
  '../features/compliance/FrameworksPage';

import { RemindersPage } from
  '../features/compliance/RemindersPage';

import NotificationsPage from
  '../features/compliance-completion/NotificationsPage';

import VerificationHubPage from
  '../features/verification/VerificationHubPage';

import VerificationReviewerConsolePage from
  '../features/verification/VerificationReviewerConsolePage';

import { ModuleAccessDenied } from
  '../features/business/ModuleAccessDenied';

import { NotFound } from './NotFound';

import { ActionsPage } from
  '../features/corrective-actions/ActionsPage';

import EmployeesPage from '../features/employees/EmployeesPage';

import EmployeePayslipsPage from
  '../features/payslips/EmployeePayslipsPage';

type ReadyContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

export function AppRouter({
  context,
}: {
  context: ReadyContext;
}) {
  const navigate = useNavigate();

  const businessId = context.business.business_id;
  const businessName = context.business.business_name;
  const currentUserId = context.user.user_id;
  const permissions = context.permissions;

  const guard = (
    permission: string | null,
    moduleName: string,
    render: () => ReactNode,
  ) => {
    if (
      permission &&
      !permissions.includes(permission)
    ) {
      return (
        <ModuleAccessDenied moduleName={moduleName} />
      );
    }

    return render();
  };

  return (
    <Routes>
      <Route
        path="/"
        element={guard(null, 'Dashboard', () => (
          <Dashboard context={context} />
        ))}
      />

      <Route
        path="/dashboard"
        element={guard(null, 'Dashboard', () => (
          <Dashboard context={context} />
        ))}
      />

      {/* ── Compliance ──────────────────────────────────────── */}
      <Route
        path="/compliance"
        element={guard(
          'compliance.frameworks.read',
          'Compliance',
          () => <ComplianceLayout />,
        )}
      >
        <Route index element={<OverviewPage />} />

        <Route
          path="frameworks"
          element={
            <FrameworksPage
              permissions={permissions}
            />
          }
        />

        <Route
          path="frameworks/:frameworkId"
          element={
            <FrameworksPage
              permissions={permissions}
            />
          }
        />

        <Route
          path="frameworks/:frameworkId/requirements/:requirementId"
          element={
            <FrameworksPage
              permissions={permissions}
            />
          }
        />

        <Route
          path="reminders"
          element={
            <RemindersPage
              permissions={permissions}
            />
          }
        />
      </Route>

      {/* ── Corrective actions ──────────────────────────────── */}
      <Route
        path="/actions"
        element={guard(
          'corrective_actions.read',
          'Corrective actions',
          () => (
            <ActionsPage
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      <Route
        path="/actions/:actionId"
        element={guard(
          'corrective_actions.read',
          'Corrective actions',
          () => (
            <ActionsPage
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Projects ────────────────────────────────────────── */}
      <Route
        path="/projects/*"
        element={guard(
          'projects.read',
          'Projects',
          () => (
            <ProjectsPage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── THE NERVE ───────────────────────────────────────── */}
      <Route
        path="/nerve"
        element={guard(
          'nerve.read',
          'THE NERVE',
          () => (
            <NervePage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      <Route
        path="/nerve/frameworks/:versionId"
        element={guard(
          'nerve.read',
          'THE NERVE',
          () => (
            <NervePage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Reports ─────────────────────────────────────────── */}
      <Route
        path="/reports/*"
        element={guard(
          'reports.read',
          'Reports',
          () => (
            <ReportsPage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              currentUserId={currentUserId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Finance ─────────────────────────────────────────── */}
      <Route
        path="/finance/*"
        element={guard(
          'finance.read',
          'Finance',
          () => (
            <FinancePage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              permissions={permissions}
            />
          ),
        )}
      />
<Route
  path="/payslips"
  element={guard(
    'payslips.read',
    'Payslips',
    () => (
      <EmployeePayslipsPage
        key={`${businessId}:${currentUserId}`}
        permissions={permissions}
      />
    ),
  )}
/>
      {/* ── CRM ─────────────────────────────────────────────── */}
      <Route
        path="/crm/*"
        element={guard(
          'crm.read',
          'CRM',
          () => (
            <CrmPage
              key={businessId}
              businessId={businessId}
              businessName={businessName}
              permissions={permissions}
            />
          ),
        )}
      />

      <Route
        path="/employees/*"
        element={guard(
          'employees.read',
          'Employees',
          () => (
            <EmployeesPage
              key={`${businessId}:${currentUserId}`}
              businessName={businessName}
              permissions={permissions}
            />
          ),
        )}
      />
      <Route
        path="/team-work"
        element={guard(
          'team_work.read',
          'Team Work',
          () => (
            <TeamWorkPage
              key={`${businessId}:${currentUserId}`}
              businessName={businessName}
              currentUserId={currentUserId}
              permissions={permissions}
              roles={context.roles}
            />
          ),
        )}
      />
      {/* ── Verification Hub ───────────────────────────────── */}
      <Route
        path="/verification-hub"
        element={guard(
          'verification_hub.read',
          'Verification Hub',
          () => (
            <VerificationHubPage
              key={businessId}
              businessId={businessId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Reviewer Console — Simulation only ─────────────── */}
      <Route
        path="/verification-reviewer"
        element={guard(
          'verification_hub.review',
          'Reviewer console',
          () => (
            <VerificationReviewerConsolePage
              key={businessId}
              businessId={businessId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Audit trail ─────────────────────────────────────── */}
      <Route
        path="/audit"
        element={guard(
          'audit.read',
          'Audit trail',
          () => (
            <AuditTrailPage
              key={businessId}
              businessId={businessId}
              permissions={permissions}
            />
          ),
        )}
      />

      {/* ── Settings ────────────────────────────────────────── */}
      <Route
        path="/settings"
        element={
          <SettingsPage
            key={businessId}
            businessId={businessId}
            businessName={businessName}
          />
        }
      />

      {/* ── Notifications ───────────────────────────────────── */}
      <Route
        path="/notifications"
        element={guard(
          'notifications.read',
          'Notifications',
          () => (
            <NotificationsPage
              key={`${businessId}:${currentUserId}`}
              businessId={businessId}
              permissions={permissions}
              onOpenCompliance={() =>
                navigate('/compliance')
              }
              onOpenActions={() =>
                navigate('/actions')
              }
            />
          ),
        )}
      />

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}