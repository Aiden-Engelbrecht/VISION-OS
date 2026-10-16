import type { ComponentType } from 'react';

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
  icon?: ComponentType<{ size?: number }>;
  permission?: string | null;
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
      },
      {
        path: '/compliance',
        label: 'Compliance',
        icon: ShieldCheck,
        permission: 'compliance.frameworks.read',
      },
      {
        path: '/reports',
        label: 'Reports',
        icon: BarChart,
        permission: 'reports.read',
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
        permission: 'corrective_actions.read',
      },
      {
        path: '/projects',
        label: 'Projects',
        icon: FolderKanban,
        permission: 'projects.read',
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
      },
      {
  path: '/payslips',
  label: 'Payslips',
  icon: FileText,
  permission: 'payslips.read',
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
      },
      {
        path: '/team-work',
        label: 'Team Work',
        icon: ListChecks,
        permission: 'team_work.read',
      },
      {
        path: '/employees',
        label: 'Employees',
        icon: Users,
        permission: 'employees.read',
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
        permission: 'verification_hub.read',
      },
      {
        path: '/audit',
        label: 'Audit trail',
        icon: ScrollText,
        permission: 'audit.read',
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
  },
];

export function findRoute(pathname: string) {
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
        pathname === candidate.item.path ||
        pathname.startsWith(`${candidate.item.path}/`),
    )
    .sort(
      (a, b) =>
        b.item.path.length - a.item.path.length,
    )[0];

  return match ?? null;
}

export function visibleGroups(
  permissions: string[],
): RouteGroup[] {
  const can = (
    permission: string | null | undefined,
  ) =>
    permission === null ||
    permission === undefined ||
    permissions.includes(permission);

  return mainRoutes
    .map((group) => ({
      group: group.group,
      items: group.items.filter((item) =>
        can(item.permission),
      ),
    }))
    .filter((group) => group.items.length > 0);
}