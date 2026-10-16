import {
  useEffect,
  useState,
} from 'react';

import {
  useNavigate,
} from 'react-router-dom';

import {
  Button,
  Drawer,
} from '../../components/ui';

import {
  listNotifications,
  markAllNotificationsRead,
  setNotificationRead,
} from '../../lib/notificationsApi';

import type {
  AppNotification,
  NotificationList,
  NotificationStatus,
} from '../../lib/notificationsApi';

import './notifications.css';

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'error';
      message: string;
    }
  | {
      kind: 'ready';
      data: NotificationList;
    };

type NotificationsDrawerProps = {
  open: boolean;
  onClose: () => void;
  onUnreadCountChanged:
    () => void;
};

const categoryLabels = {
  compliance:
    'Compliance',
  actions:
    'Corrective action',
  projects:
    'Projects',
  finance:
    'Finance',
  crm:
    'CRM',
  administration:
    'Administration',
  verification:
    'Verification Hub',
  system:
    'System',
} as const;

const stageLabels = {
  upcoming:
    'Upcoming',
  due:
    'Due today',
  overdue:
    'Overdue',
} as const;

function formatDate(
  value: string,
): string {
  const date =
    new Date(
      `${value}T00:00:00`,
    );

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    },
  ).format(date);
}

function formatTime(
  value: string,
): string {
  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    },
  ).format(date);
}

function notificationDestination(
  notification:
    AppNotification,
): string | null {
  if (
    notification.category ===
      'verification' &&
    notification.entity_name ===
      'verification_submission'
  ) {
    return `/actions?source=verification&submission=${notification.entity_id}`;
  }

  return (
    notification.action_path ??
    null
  );
}

function NotificationRow({
  notification,
  busy,
  onOpen,
  onToggleRead,
}: {
  notification:
    AppNotification;
  busy: boolean;
  onOpen: (
    notification:
      AppNotification,
  ) => void;
  onToggleRead: (
    notification:
      AppNotification,
  ) => void;
}) {
  const stageLabel =
    notification.reminder_stage ===
    null
      ? null
      : stageLabels[
          notification.reminder_stage
        ];

  const isVerification =
    notification.category ===
    'verification';

  const destination =
    notificationDestination(
      notification,
    );

  return (
    <article
      className={[
        'notifications__item',
        notification.is_read
          ? 'is-read'
          : 'is-unread',
      ].join(' ')}
    >
      <div className="notifications__item-topline">
        <div className="notifications__labels">
          {!notification.is_read && (
            <span
              className="notifications__unread-dot"
              aria-label="Unread"
            />
          )}

          <span className="notifications__category">
            {
              categoryLabels[
                notification.category
              ]
            }
          </span>

          {stageLabel && (
            <span
              className={[
                'notifications__stage',
                `notifications__stage--${notification.severity}`,
              ].join(' ')}
            >
              {stageLabel}
            </span>
          )}
        </div>

        <time
          className="notifications__received"
          dateTime={
            notification.sent_at
          }
        >
          {formatTime(
            notification.sent_at,
          )}
        </time>
      </div>

      <h3>
        {notification.title}
      </h3>

      <p className="notifications__message">
        {notification.message}
      </p>

      {isVerification && (
        <p className="notifications__simulation-note">
          Simulated Verification
          Hub workflow record
        </p>
      )}

      {notification.due_date && (
        <p className="notifications__due">
          Due{' '}
          {formatDate(
            notification.due_date,
          )}
        </p>
      )}

      <div className="notifications__item-actions">
        {destination && (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() =>
              onOpen(
                notification,
              )
            }
          >
            {isVerification
              ? 'Open action'
              : 'Open'}
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          loading={busy}
          onClick={() =>
            onToggleRead(
              notification,
            )
          }
        >
          {notification.is_read
            ? 'Mark unread'
            : 'Mark read'}
        </Button>
      </div>
    </article>
  );
}

export function NotificationsDrawer({
  open,
  onClose,
  onUnreadCountChanged,
}: NotificationsDrawerProps) {
  const navigate =
    useNavigate();

  const [
    status,
    setStatus,
  ] =
    useState<NotificationStatus>(
      'all',
    );

  const [
    offset,
    setOffset,
  ] = useState(0);

  const [
    revision,
    setRevision,
  ] = useState(0);

  const [
    state,
    setState,
  ] = useState<LoadState>({
    kind: 'loading',
  });

  const [
    busyId,
    setBusyId,
  ] = useState<
    number | null
  >(null);

  const [
    markingAll,
    setMarkingAll,
  ] = useState(false);

  const [
    actionError,
    setActionError,
  ] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller =
      new AbortController();

    listNotifications({
      status,
      limit: 20,
      offset,
      signal:
        controller.signal,
    })
      .then((data) => {
        if (
          !controller.signal
            .aborted
        ) {
          setState({
            kind: 'ready',
            data,
          });
        }
      })
      .catch(
        (
          error: unknown,
        ) => {
          if (
            !controller.signal
              .aborted
          ) {
            setState({
              kind: 'error',
              message:
                error instanceof
                Error
                  ? error.message
                  : 'Notifications could not be loaded.',
            });
          }
        },
      );

    return () => {
      controller.abort();
    };
  }, [
    open,
    offset,
    revision,
    status,
  ]);

  function refresh() {
    setActionError('');
    setState({
      kind: 'loading',
    });

    setRevision(
      (current) =>
        current + 1,
    );
  }

  function changeStatus(
    nextStatus:
      NotificationStatus,
  ) {
    if (
      nextStatus ===
      status
    ) {
      return;
    }

    setStatus(
      nextStatus,
    );

    setOffset(0);

    setState({
      kind: 'loading',
    });
  }

  async function toggleRead(
    notification:
      AppNotification,
  ) {
    setBusyId(
      notification.notification_id,
    );

    setActionError('');

    try {
      await setNotificationRead(
        notification.notification_id,
        !notification.is_read,
      );

      onUnreadCountChanged();
      refresh();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The notification could not be updated.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function openNotification(
    notification:
      AppNotification,
  ) {
    setBusyId(
      notification.notification_id,
    );

    setActionError('');

    try {
      if (
        !notification.is_read
      ) {
        await setNotificationRead(
          notification.notification_id,
          true,
        );

        onUnreadCountChanged();
      }

      const destination =
        notificationDestination(
          notification,
        );

      if (destination) {
        onClose();
        navigate(
          destination,
        );
      }
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The notification could not be opened.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    setActionError('');

    try {
      await markAllNotificationsRead();
      onUnreadCountChanged();
      refresh();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Notifications could not be marked as read.',
      );
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount =
    state.kind === 'ready'
      ? state.data.unread_count
      : 0;

  const footer =
    state.kind === 'ready'
      ? (
          <div className="notifications__footer">
            <Button
              variant="ghost"
              size="sm"
              onClick={
                refresh
              }
            >
              Refresh
            </Button>

            {unreadCount >
              0 && (
              <Button
                variant="secondary"
                size="sm"
                loading={
                  markingAll
                }
                onClick={() =>
                  void markAllRead()
                }
              >
                Mark all read
              </Button>
            )}
          </div>
        )
      : undefined;

  return (
    <Drawer
      open={open}
      title="Notifications"
      subtitle={
        unreadCount > 0
          ? `${unreadCount} unread`
          : 'Your business alerts and assigned work'
      }
      footer={footer}
      locked={
        markingAll
      }
      className="notifications-drawer"
      onClose={onClose}
    >
      <div className="notifications">
        <div
          className="notifications__filters"
          aria-label="Notification filters"
        >
          <button
            type="button"
            className={
              status === 'all'
                ? 'is-active'
                : ''
            }
            aria-pressed={
              status === 'all'
            }
            onClick={() =>
              changeStatus(
                'all',
              )
            }
          >
            All
          </button>

          <button
            type="button"
            className={
              status ===
              'unread'
                ? 'is-active'
                : ''
            }
            aria-pressed={
              status ===
              'unread'
            }
            onClick={() =>
              changeStatus(
                'unread',
              )
            }
          >
            Unread
          </button>
        </div>

        {actionError && (
          <p
            className="notifications__error"
            role="alert"
          >
            {actionError}
          </p>
        )}

        {state.kind ===
          'loading' && (
          <div
            className="notifications__loading"
            role="status"
          >
            Loading
            notifications…
          </div>
        )}

        {state.kind ===
          'error' && (
          <div className="notifications__empty">
            <h3>
              Notifications
              unavailable
            </h3>

            <p>
              {state.message}
            </p>

            <Button
              variant="secondary"
              size="sm"
              onClick={
                refresh
              }
            >
              Try again
            </Button>
          </div>
        )}

        {state.kind ===
          'ready' &&
          state.data
            .notifications
            .length === 0 && (
            <div className="notifications__empty">
              <div
                className="notifications__empty-mark"
                aria-hidden="true"
              >
                ✓
              </div>

              <h3>
                You’re all caught
                up
              </h3>

              <p>
                {status ===
                'unread'
                  ? 'There are no unread notifications.'
                  : 'There are no notifications to display.'}
              </p>
            </div>
          )}

        {state.kind ===
          'ready' &&
          state.data
            .notifications
            .length > 0 && (
            <div className="notifications__list">
              {state.data.notifications.map(
                (
                  notification,
                ) => (
                  <NotificationRow
                    key={
                      notification.notification_id
                    }
                    notification={
                      notification
                    }
                    busy={
                      busyId ===
                      notification.notification_id
                    }
                    onOpen={(
                      selected,
                    ) => {
                      void openNotification(
                        selected,
                      );
                    }}
                    onToggleRead={(
                      selected,
                    ) => {
                      void toggleRead(
                        selected,
                      );
                    }}
                  />
                ),
              )}
            </div>
          )}

        {state.kind ===
          'ready' &&
          state.data
            .pagination
            .total > 20 && (
            <div className="notifications__pagination">
              <span>
                {state.data
                  .pagination
                  .offset + 1}
                –
                {Math.min(
                  state.data
                    .pagination
                    .offset +
                    state.data
                      .pagination
                      .limit,
                  state.data
                    .pagination
                    .total,
                )}{' '}
                of{' '}
                {
                  state.data
                    .pagination
                    .total
                }
              </span>

              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={
                    offset === 0
                  }
                  onClick={() =>
                    setOffset(
                      Math.max(
                        0,
                        offset - 20,
                      ),
                    )
                  }
                >
                  Previous
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={
                    offset + 20 >=
                    state.data
                      .pagination
                      .total
                  }
                  onClick={() =>
                    setOffset(
                      offset + 20,
                    )
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          )}
      </div>
    </Drawer>
  );
}