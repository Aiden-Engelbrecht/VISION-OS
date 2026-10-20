import type {
  ComponentType,
} from 'react';

import {
  BarChart,
  FileText,
  FolderKanban,
  Home,
  ListChecks,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from '../components/icons';

export type RouteItem = {
  path: string;
  label: string;
  icon?: ComponentType<{
    size?: number;
  }>;
  permission?: string | null;
  tourId?: string;
};

export type RouteGroup = {
  group: string | null;
  items: RouteItem[];
};

export const mainRoutes: RouteGroup[] = [
  {
    group: null,
    items: [
      {
        path: '/dashboard',
        label: 'Dashboard',
        icon: Home,
        permission: null,
        tourId: 'sidebar-dashboard',
      },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      {
        path: '/nerve',
        label: 'THE NERVE',
        icon: Sparkles,
        permission: 'nerve.read',
        tourId: 'sidebar-nerve',
      },
      {
        path: '/compliance',
        label: 'Compliance',
        icon: ShieldCheck,
        permission:
          'compliance.frameworks.read',
        tourId: 'sidebar-compliance',
      },
      {
        path: '/reports',
        label: 'Reports',
        icon: BarChart,
        permission: 'reports.read',
        tourId: 'sidebar-reports',
      },
    ],
  },
  {
    group: 'Operations',
    items: [
      {
        path: '/actions',
        label: 'Corrective actions',
        icon: ListChecks,
        permission:
          'corrective_actions.read',
        tourId: 'sidebar-actions',
      },
      {
        path: '/projects',
        label: 'Projects',
        icon: FolderKanban,
        permission: 'projects.read',
        tourId: 'sidebar-projects',
      },
    ],
  },
  {
    group: 'Money',
    items: [
      {
        path: '/finance',
        label: 'Finance',
        icon: Wallet,
        permission: 'finance.read',
        tourId: 'sidebar-finance',
      },
      {
        path: '/payslips',
        label: 'Payslips',
        icon: FileText,
        permission: 'payslips.read',
        tourId: 'sidebar-payslips',
      },
    ],
  },
  {
    group: 'Relationships',
    items: [
      {
        path: '/crm',
        label: 'CRM',
        icon: Users,
        permission: 'crm.read',
        tourId: 'sidebar-crm',
      },
      {
        path: '/team-work',
        label: 'Team Work',
        icon: ListChecks,
        permission: 'team_work.read',
        tourId: 'sidebar-team-work',
      },
      {
        path: '/employees',
        label: 'Employees',
        icon: Users,
        permission: 'employees.read',
        tourId: 'sidebar-employees',
      },
    ],
  },
  {
    group: 'Governance',
    items: [
      {
        path: '/verification-hub',
        label: 'Verification Hub',
        icon: FileText,
        permission:
          'verification_hub.read',
        tourId:
          'sidebar-verification-hub',
      },
      {
        path: '/audit',
        label: 'Audit trail',
        icon: ScrollText,
        permission: 'audit.read',
        tourId: 'sidebar-audit',
      },
    ],
  },
];

export const bottomRoutes: RouteItem[] = [
  {
    path: '/settings',
    label: 'Settings',
    icon: Settings,
    permission: null,
    tourId: 'sidebar-settings',
  },
];

export function findRoute(
  pathname: string,
) {
  const candidates: Array<{
    group: string | null;
    item: RouteItem;
  }> = [];

  for (const group of mainRoutes) {
    for (const item of group.items) {
      candidates.push({
        group: group.group,
        item,
      });
    }
  }

  for (const item of bottomRoutes) {
    candidates.push({
      group: null,
      item,
    });
  }

  const match = candidates
    .filter(
      (candidate) =>
        pathname ===
          candidate.item.path ||
        pathname.startsWith(
          `${candidate.item.path}/`,
        ),
    )
    .sort(
      (left, right) =>
        right.item.path.length -
        left.item.path.length,
    )[0];

  return match ?? null;
}

export function visibleGroups(
  permissions: string[],
): RouteGroup[] {
  const can = (
    permission:
      | string
      | null
      | undefined,
  ) =>
    permission === null ||
    permission === undefined ||
    permissions.includes(permission);

  return mainRoutes
    .map((group) => ({
      group: group.group,
      items: group.items.filter(
        (item) =>
          can(item.permission),
      ),
    }))
    .filter(
      (group) =>
        group.items.length > 0,
    );
}