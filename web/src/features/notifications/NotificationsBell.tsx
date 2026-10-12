import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import { Bell } from '../../components/icons';

import {
  getUnreadCount,
} from '../../lib/notificationsApi';

import { NotificationsDrawer } from './NotificationsDrawer';

import './notifications.css';

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] =
    useState(0);

  const refreshUnreadCount =
    useCallback(async () => {
      try {
        const count = await getUnreadCount();
        setUnreadCount(count);
      } catch {
        /*
         * The bell remains usable if the count request
         * temporarily fails. The drawer will display its
         * own retry state.
         */
      }
    }, []);

  useEffect(() => {
    void refreshUnreadCount();

    const intervalId = window.setInterval(() => {
      void refreshUnreadCount();
    }, 60000);

    function handleWindowFocus() {
      void refreshUnreadCount();
    }

    window.addEventListener(
      'focus',
      handleWindowFocus,
    );

    return () => {
      window.clearInterval(intervalId);

      window.removeEventListener(
        'focus',
        handleWindowFocus,
      );
    };
  }, [refreshUnreadCount]);

  const visibleCount =
    unreadCount > 9
      ? '9+'
      : String(unreadCount);

  return (
    <>
      <button
        type="button"
        className="shell__toggle notification-bell"
        aria-label={
          unreadCount > 0
            ? `Open notifications. ${unreadCount} unread.`
            : 'Open notifications'
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Notifications"
        onClick={() => {
          setOpen(true);
          void refreshUnreadCount();
        }}
      >
        <Bell size={18} />

        {unreadCount > 0 ? (
          <span
            className="notification-bell__count"
            aria-hidden="true"
          >
            {visibleCount}
          </span>
        ) : null}
      </button>

      <NotificationsDrawer
        open={open}
        onClose={() => setOpen(false)}
        onUnreadCountChanged={() => {
          void refreshUnreadCount();
        }}
      />
    </>
  );
}