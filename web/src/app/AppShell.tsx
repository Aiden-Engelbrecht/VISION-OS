import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import type {
  ReactNode,
} from 'react';

import type {
  BusinessContext,
} from '../lib/businessApi';

import { useGuidedTour } from
  '../features/guided-tour/guidedTour.context';

import { workspaceTour } from
  '../features/guided-tour/tourDefinitions';

import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

import './Shell.css';

type ReadyContext = Extract<
  BusinessContext,
  {
    onboarding_required: false;
  }
>;

const STORAGE_KEY =
  'vision.sidebar.collapsed';

export function AppShell({
  context,
  onSignOut,
  children,
}: {
  context: ReadyContext;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] =
    useState(() => {
      if (
        typeof window === 'undefined'
      ) {
        return false;
      }

      return (
        window.localStorage.getItem(
          STORAGE_KEY,
        ) === '1'
      );
    });

  const { startTour } =
    useGuidedTour();

  useEffect(() => {
    window.localStorage.setItem(
      STORAGE_KEY,
      collapsed ? '1' : '0',
    );
  }, [collapsed]);

  const permissions =
    context.permissions;

  const showNotifications =
    permissions.includes(
      'notifications.read',
    );

  const userRole =
    context.roles.length > 0
      ? context.roles[0]
      : 'Member';

  const userName =
    `${context.user.first_name} ${context.user.last_name}`.trim();

  const handleStartGuide =
    useCallback(() => {
      const startDelay = collapsed
        ? 280
        : 0;

      setCollapsed(false);

      window.setTimeout(() => {
        startTour(workspaceTour);
      }, startDelay);
    }, [
      collapsed,
      startTour,
    ]);

  return (
    <div
      className={
        collapsed
          ? 'shell shell--collapsed'
          : 'shell'
      }
    >
      <Sidebar
        businessName={
          context.business.business_name
        }
        userName={userName}
        userRole={userRole}
        permissions={permissions}
        collapsed={collapsed}
        onSignOut={onSignOut}
      />

      <div className="shell__main">
        <Topbar
          onToggleSidebar={() =>
            setCollapsed(
              (current) => !current,
            )
          }
          onStartGuide={
            handleStartGuide
          }
          showNotifications={
            showNotifications
          }
        />

        <main className="shell__content">
          <div className="shell__content-inner">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}