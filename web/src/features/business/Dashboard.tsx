import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { BusinessContext } from '../../lib/businessApi';
import {
  ShieldCheck,
  ListChecks,
  FolderKanban,
  Sparkles,
  BarChart as BarChartIcon,
  Wallet,
  Users,
  ScrollText,
} from '../../components/icons';
import { supabase } from '../../lib/supabase';
import { StatusBanner } from './dashboard/StatusBanner';
import { HealthTiles } from './dashboard/HealthTiles';
import type { HealthTile, HealthTone } from './dashboard/HealthTiles';
import { AttentionList } from './dashboard/AttentionList';
import type { AttentionItem } from './dashboard/AttentionList';
import { ComplianceRing } from './dashboard/ComplianceRing';
import { CashSummary } from './dashboard/CashSummary';
import type { CashRow, CashDelta } from './dashboard/CashSummary';
import { DashboardCalendar } from './dashboard/DashboardCalendar';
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
    icon: BarChartIcon,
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

type ComplianceOverview = {
  assessment_summary?: {
    requirements?: number;
    assessed?: number;
    not_assessed?: number;
    compliant?: number;
    partially_compliant?: number;
    non_compliant?: number;
    internal_average_score?: number | null;
    overdue_requirements?: number;
    upcoming_requirements?: number;
  };
  open_actions?: number;
};

type FinanceOverview = {
  cash?: {
    cash_in?: string;
    cash_out?: string;
    net_cash_movement?: string;
  };
  receivables_now?: {
    outstanding?: string;
    overdue?: string;
    open_invoice_count?: number;
  };
};

type ProjectsOverview = {
  tasks?: {
    total?: number;
    todo?: number;
    in_progress?: number;
    in_review?: number;
    done?: number;
    cancelled?: number;
    blocked?: number;
    overdue?: number;
  };
};

export default function Dashboard({ context }: { context: ReadyContext }) {
  const permissions = context.permissions;

  const canCompliance =
    permissions.includes('compliance.frameworks.read');
  const canFinance = permissions.includes('finance.read');
  const canProjects = permissions.includes('projects.read');

  const [compliance, setCompliance] =
    useState<ComplianceOverview | null>(null);
  const [finance, setFinance] = useState<FinanceOverview | null>(null);
    const [previousFinance, setPreviousFinance] = useState<FinanceOverview | null>(null);
  const [projects, setProjects] = useState<ProjectsOverview | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;

      async function get<T>(path: string): Promise<T | null> {
        try {
          const res = await fetch(path, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) return null;
          return (await res.json()) as T;
        } catch {
          return null;
        }
      }

      const today = new Date();
      const currentFrom = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
      const currentTo = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

      const prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const previousFrom = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}-01`;

      // Previous period ends on the same day-of-month as today,
      // clamped to the last day of the previous month.
      const daysInPrevMonth = new Date(
        prevMonth.getFullYear(),
        prevMonth.getMonth() + 1,
        0,
      ).getDate();
      const prevDay = Math.min(today.getDate(), daysInPrevMonth);
      const previousTo = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}-${String(prevDay).padStart(2, '0')}`;

      const currentQuery = `?from_date=${currentFrom}&to_date=${currentTo}`;
      const previousQuery = `?from_date=${previousFrom}&to_date=${previousTo}`;

      const [comp, fin, prevFin, proj] = await Promise.all([
        canCompliance
          ? get<ComplianceOverview>('/api/compliance-workspace/overview')
          : Promise.resolve(null),
        canFinance
          ? get<FinanceOverview>(`/api/finance/overview${currentQuery}`)
          : Promise.resolve(null),
        canFinance
          ? get<FinanceOverview>(`/api/finance/overview${previousQuery}`)
          : Promise.resolve(null),
        canProjects
          ? get<ProjectsOverview>('/api/project-workspace/overview')
          : Promise.resolve(null),
      ]);

      if (!active) return;

      setCompliance(comp);
      setFinance(fin);
      setPreviousFinance(prevFin);
      setProjects(proj);
    }

    void load();

    return () => {
      active = false;
    };
  }, [canCompliance, canFinance, canProjects]);

  // ── Health tiles ──────────────────────────────────────────────
  const tiles: HealthTile[] = [];

  if (canFinance) {
    const cashNet = Number(finance?.cash?.net_cash_movement ?? '0');
    const receivablesOverdue = Number(
      finance?.receivables_now?.overdue ?? '0',
    );
    const cashHealthy = cashNet >= 0 && receivablesOverdue === 0;
    const tone: HealthTone = cashHealthy ? 'healthy' : 'attention';

    tiles.push({
      to: '/finance',
      label: 'Finance',
      status: cashHealthy ? 'Healthy' : 'Attention Required',
      description: cashHealthy
        ? 'Cash position is stable.'
        : `${formatZar(receivablesOverdue.toString())} overdue.`,
      tone,
      icon: Wallet,
    });
  }

  if (canCompliance) {
    const summary = compliance?.assessment_summary;
    const score = summary?.internal_average_score ?? 0;
    const overdue = summary?.overdue_requirements ?? 0;
    const tone: HealthTone =
      overdue > 0 || score < 50
        ? 'attention'
        : score >= 80
          ? 'healthy'
          : 'attention';

    tiles.push({
      to: '/compliance',
      label: 'Compliance',
      status: tone === 'healthy' ? 'Healthy' : 'Action Required',
      description:
        tone === 'healthy'
          ? `Compliance score ${score}%.`
          : `Compliance score ${score}%.`,
      tone,
      icon: ShieldCheck,
    });
  }

  if (canProjects) {
    const tasks = projects?.tasks;
    const overdue = tasks?.overdue ?? 0;
    const open =
      (tasks?.todo ?? 0) +
      (tasks?.in_progress ?? 0) +
      (tasks?.in_review ?? 0);

    tiles.push({
      to: '/projects',
      label: 'Projects',
      status: overdue === 0 ? 'Healthy' : 'Attention Required',
      description:
        overdue === 0
          ? 'Projects on track.'
          : `${overdue} task${overdue === 1 ? '' : 's'} overdue.`,
      tone: overdue === 0 ? 'healthy' : 'attention',
      icon: FolderKanban,
    });
  }

  if (permissions.includes('crm.read')) {
    tiles.push({
      to: '/crm',
      label: 'Customers',
      status: 'Healthy',
      description: 'Customer records accessible.',
      tone: 'healthy',
      icon: Users,
    });
  }

  if (permissions.includes('notifications.read')) {
    tiles.push({
      to: '/nerve',
      label: 'Operations',
      status: 'Healthy',
      description: 'Operations running smoothly.',
      tone: 'healthy',
      icon: Sparkles,
    });
  }

  // ── Attention list ────────────────────────────────────────────
  const attention: AttentionItem[] = [];

  if (canCompliance) {
    const summary = compliance?.assessment_summary;
    const overdueReviews = summary?.overdue_requirements ?? 0;
    const openActions = compliance?.open_actions ?? 0;

    if (overdueReviews > 0) {
      attention.push({
        id: 'compliance-reviews',
        to: '/compliance',
        primary: `${overdueReviews} overdue compliance review${overdueReviews === 1 ? '' : 's'}`,
        secondary: 'Reviews past their scheduled date',
        tone: 'danger',
      });
    }
    if (openActions > 0) {
      attention.push({
        id: 'compliance-actions',
        to: '/actions',
        primary: `${openActions} open corrective action${openActions === 1 ? '' : 's'}`,
        secondary: 'Awaiting completion',
        tone: 'warning',
      });
    }
  }

  if (canFinance) {
    const overdue = finance?.receivables_now?.overdue;
    if (overdue && overdue !== '0.00') {
      attention.push({
        id: 'finance-overdue',
        to: '/finance',
        primary: `${formatZar(overdue)} in overdue invoices`,
        secondary: 'Money outstanding past due date',
        tone: 'danger',
      });
    }
  }

  if (canProjects) {
    const overdue = projects?.tasks?.overdue ?? 0;
    if (overdue > 0) {
      attention.push({
        id: 'projects-overdue',
        to: '/projects',
        primary: `${overdue} overdue task${overdue === 1 ? '' : 's'}`,
        secondary: 'Past their due date',
        tone: 'warning',
      });
    }
  }

  // ── Cash chart ────────────────────────────────────────────────
   // ── Cash position rows ────────────────────────────────────────
    // ── Cash position rows with period comparison ─────────────────
  const cashRows: CashRow[] = [];

  if (canFinance && finance?.cash) {
    const currentIn = Number(finance.cash.cash_in ?? '0');
    const currentOut = Number(finance.cash.cash_out ?? '0');
    const currentNet = Number(finance.cash.net_cash_movement ?? '0');

    const previousIn = Number(previousFinance?.cash?.cash_in ?? '0');
    const previousOut = Number(previousFinance?.cash?.cash_out ?? '0');
    const previousNet = Number(
      previousFinance?.cash?.net_cash_movement ?? '0',
    );

    const moneyDelta = (
      current: number,
      previous: number,
      higherIsGood: boolean,
    ): CashDelta => {
      if (previous === 0 && current === 0) {
        return { direction: 'flat', percent: 0, sentiment: 'neutral' };
      }

      if (previous === 0) {
        return { direction: 'new', percent: 0, sentiment: 'neutral' };
      }

      const percent = Math.round(((current - previous) / Math.abs(previous)) * 100);

      if (percent === 0) {
        return { direction: 'flat', percent: 0, sentiment: 'neutral' };
      }

      const up = percent > 0;
      const sentiment = up === higherIsGood ? 'good' : 'bad';

      return {
        direction: up ? 'up' : 'down',
        percent,
        sentiment,
      };
    };

    cashRows.push({
      label: 'Cash in',
      value: formatZar(finance.cash.cash_in ?? '0'),
      tone: 'positive',
      delta: moneyDelta(currentIn, previousIn, true),
    });

    cashRows.push({
      label: 'Cash out',
      value: formatZar(finance.cash.cash_out ?? '0'),
      tone: 'negative',
      delta: moneyDelta(currentOut, previousOut, false),
    });

    cashRows.push({
      label: 'Net movement',
      value: formatZar(finance.cash.net_cash_movement ?? '0'),
      tone: currentNet >= 0 ? 'positive' : 'negative',
      delta: moneyDelta(currentNet, previousNet, true),
    });
  }

  const ringStats: Array<{
    label: string;
    value: string | number;
    tone?: 'danger' | 'success' | 'warning';
  }> = [];

  if (canCompliance && compliance?.assessment_summary) {
    const s = compliance.assessment_summary;
    ringStats.push({
      label: 'Met',
      value: s.compliant ?? 0,
      tone: 'success',
    });
    ringStats.push({
      label: 'Partial',
      value: s.partially_compliant ?? 0,
      tone: 'warning',
    });
    ringStats.push({
      label: 'Non-compliant',
      value: s.non_compliant ?? 0,
      tone: 'danger',
    });
    ringStats.push({
      label: 'Not assessed',
      value: s.not_assessed ?? 0,
    });
  }

  const summary = compliance?.assessment_summary;

  const pulseBits: string[] = [];
  if (summary?.overdue_requirements) {
    pulseBits.push(
      `${summary.overdue_requirements} overdue review${summary.overdue_requirements === 1 ? '' : 's'}`,
    );
  }
  if (
    finance?.receivables_now?.overdue &&
    finance.receivables_now.overdue !== '0.00'
  ) {
    pulseBits.push('overdue invoices');
  }
  if ((compliance?.open_actions ?? 0) > 0) {
    pulseBits.push(
      `${compliance?.open_actions} open action${compliance?.open_actions === 1 ? '' : 's'}`,
    );
  }

  const pulseLine =
    pulseBits.length === 0
      ? 'Everything is up to date.'
      : pulseBits.join(' · ');


  const visible = quickLinks.filter(
    (link) =>
      link.permission === null ||
      permissions.includes(link.permission),
  );

  return (
    <section className="stack stack-6 dash-page">
      <StatusBanner
        firstName={context.user.first_name}
        statusLine={`Here's what is happening across ${context.business.business_name}.`}
        attentionCount={attention.length}
        pulseLine={pulseLine}
      />

      <div>
        <h2 className="dash-section-title">Business health overview</h2>
        <HealthTiles tiles={tiles} />
      </div>

      

      {(attention.length > 0 || canCompliance) && (
        <div className="dash-two-col">
          <AttentionList
            title="Needs attention"
            items={attention}
            emptyMessage="Everything looks up to date."
            footerTo={canCompliance ? '/compliance' : undefined}
            footerLabel={canCompliance ? 'Open compliance' : undefined}
          />

          {canCompliance && compliance?.assessment_summary && (
            <ComplianceRing
              score={
                compliance.assessment_summary
                  .internal_average_score ?? 0
              }
              stats={ringStats}
              footerTo="/compliance"
              footerLabel="Open compliance"
            />
          )}
        </div>
      )}

      {(permissions.includes('calendar.read')) && (
        <DashboardCalendar canManage={permissions.includes('calendar.manage')} />
      )}

      {canFinance && cashRows.length > 0 && (
        <CashSummary
          rows={cashRows}
          periodLabel="1st of month to today"
          footerTo="/finance"
          footerLabel="Open finance"
        />
      )}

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

function formatZar(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'R 0,00';
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
  }).format(n);
}