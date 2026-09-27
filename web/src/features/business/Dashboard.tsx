import { Link } from 'react-router-dom';
import type { BusinessContext } from '../../lib/businessApi';
import { PageHeader } from '../../components/ui';
import {
  ShieldCheck,
  ListChecks,
  FolderKanban,
  Sparkles,
  BarChart,
  Wallet,
  Users,
  ScrollText,
} from '../../components/icons';
import './dashboard.css';

type ReadyContext = Extract<
  BusinessContext,
  { onboarding_required: false }
>;

type QuickLink = {
  to: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number }>;
  permission: string | null;
};

const quickLinks: QuickLink[] = [
  {
    to: '/compliance',
    label: 'Compliance',
    description: 'Frameworks, requirements and assessments',
    icon: ShieldCheck,
    permission: 'compliance.frameworks.read',
  },
  {
    to: '/actions',
    label: 'Corrective actions',
    description: 'Track work needed to close findings',
    icon: ListChecks,
    permission: 'corrective_actions.read',
  },
  {
    to: '/projects',
    label: 'Projects & tasks',
    description: 'Plan and deliver work',
    icon: FolderKanban,
    permission: 'projects.read',
  },
  {
    to: '/nerve',
    label: 'THE NERVE',
    description: 'Business pulse and AI assistance',
    icon: Sparkles,
    permission: 'nerve.read',
  },
  {
    to: '/reports',
    label: 'Reports',
    description: 'Analytics and saved report snapshots',
    icon: BarChart,
    permission: 'reports.read',
  },
  {
    to: '/finance',
    label: 'Finance',
    description: 'Invoices, payments and cash records',
    icon: Wallet,
    permission: 'finance.read',
  },
  {
    to: '/crm',
    label: 'CRM',
    description: 'Customers and interactions',
    icon: Users,
    permission: 'crm.read',
  },
  {
    to: '/audit',
    label: 'Audit trail',
    description: 'Cross-module change history',
    icon: ScrollText,
    permission: 'audit.read',
  },
];

export default function Dashboard({ context }: { context: ReadyContext }) {
  const permissions = context.permissions;

  const visible = quickLinks.filter(
    (link) =>
      link.permission === null ||
      permissions.includes(link.permission),
  );

  return (
    <section className="stack stack-6">
      <PageHeader
        title={`Welcome back, ${context.user.first_name}`}
        description={`Signed in to ${context.business.business_name}.`}
      />

      <div className="dash-context">
        <div className="dash-context__item">
          <span className="dash-context__label">Business</span>
          <span className="dash-context__value">
            {context.business.business_name}
          </span>
        </div>

        <div className="dash-context__item">
          <span className="dash-context__label">Your name</span>
          <span className="dash-context__value">
            {context.user.first_name} {context.user.last_name}
          </span>
        </div>

        <div className="dash-context__item">
          <span className="dash-context__label">Email</span>
          <span className="dash-context__value">
            {context.user.email}
          </span>
        </div>

        <div className="dash-context__item">
          <span className="dash-context__label">Role</span>
          <span className="dash-context__value">
            {context.roles.length > 0
              ? context.roles.join(', ')
              : 'Member'}
          </span>
        </div>
      </div>

      <div>
        <h2 className="dash-section-title">Quick actions</h2>

        {visible.length === 0 ? (
          <p className="text-secondary">
            You do not have permission for any modules yet.
          </p>
        ) : (
          <div className="dash-grid">
            {visible.map((link) => {
              const Icon = link.icon;

              return (
                <Link key={link.to} to={link.to} className="dash-card">
                  <span className="dash-card__icon">
                    <Icon size={18} />
                  </span>
                  <span className="dash-card__body">
                    <span className="dash-card__label">{link.label}</span>
                    <span className="dash-card__description">
                      {link.description}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
