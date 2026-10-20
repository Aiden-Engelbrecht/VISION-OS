import type {
  TourDefinition,
} from './guidedTour.types';

export const workspaceTour:
  TourDefinition = {
  key: 'vision-os-workspace-tour-v1',
  label: 'VISION-OS workspace tour',
  steps: [
    {
      target: 'workspace-brand',
      title: 'Welcome to VISION-OS',
      content:
        'This workspace brings your operations, people, evidence and governance records together. The guide will point out the areas available to your role.',
      placement: 'right',
      spotlightPadding: 10,
    },
    {
      target: 'sidebar-dashboard',
      title: 'Your business overview',
      content:
        'The Dashboard gives you a quick view of the business areas that need attention. Use it as your starting point each day.',
      placement: 'right',
      spotlightPadding: 6,
    },
    {
      target: 'sidebar-nerve',
      title: 'Ask THE NERVE',
      content:
        'THE NERVE helps you understand information already recorded in VISION-OS and guides you towards the next useful action.',
      placement: 'right',
      requiredPermission: 'nerve.read',
      spotlightPadding: 6,
    },
    {
      target: 'sidebar-projects',
      title: 'Manage projects and tasks',
      content:
        'Projects organise work received from clients. Tasks inside each project can then be assigned and tracked through completion.',
      placement: 'right',
      requiredPermission: 'projects.read',
      spotlightPadding: 6,
    },
    {
      target: 'sidebar-team-work',
      title: 'Send work for review',
      content:
        'Team Work supports the manager-to-employee workflow. Assigned work can include instructions, completion evidence and a review decision.',
      placement: 'right',
      requiredPermission: 'team_work.read',
      spotlightPadding: 6,
    },
    {
      target: 'sidebar-employees',
      title: 'Manage your people',
      content:
        'The Employees area keeps staff details, reporting relationships and employee documents together in one simple directory.',
      placement: 'right',
      requiredPermission: 'employees.read',
      spotlightPadding: 6,
    },
    {
      target: 'sidebar-compliance',
      title: 'Understand compliance',
      content:
        'Compliance contains the frameworks, requirements, supporting documents and reminders used to organise your compliance work.',
      placement: 'right',
      requiredPermission:
        'compliance.frameworks.read',
      spotlightPadding: 6,
    },
    {
      target:
        'sidebar-verification-hub',
      title: 'Prepare a verification record',
      content:
        'The Verification Hub packages declarations and evidence for simulated external review. It records the process but does not issue a real authority certificate.',
      placement: 'right',
      requiredPermission:
        'verification_hub.read',
      spotlightPadding: 6,
    },
    {
      target: 'guide-me-button',
      title: 'Return whenever you need help',
      content:
        'Select Guide me at any time to replay this walkthrough. Only the areas available to your account will be included.',
      placement: 'bottom',
      spotlightPadding: 8,
    },
  ],
};