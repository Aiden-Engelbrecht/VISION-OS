import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import './compliance.css';

export function ComplianceLayout() {
  const location = useLocation();

  const tabs = [
    { to: '/compliance', label: 'Overview', end: true },
    { to: '/compliance/frameworks', label: 'Frameworks' },
    { to: '/compliance/reminders', label: 'Reminders' },
  ];

  const isActive = (to: string, end?: boolean) => {
    if (end) return location.pathname === to;
    return (
      location.pathname === to ||
      location.pathname.startsWith(`${to}/`)
    );
  };

  return (
    <div className="compliance">
      <PageHeader
        title="Compliance"
        description="Manage frameworks, requirements, assessments, and evidence."
      />

      <nav className="compliance__tabs" aria-label="Compliance sections">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={
              isActive(tab.to, tab.end)
                ? 'compliance__tab is-active'
                : 'compliance__tab'
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <div className="compliance__content">
        <Outlet />
      </div>
    </div>
  );
}