import { useState } from 'react';

import {
  BASE,
  NotificationListSchema,
  NotificationResultSchema,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  ComplianceNotification,
} from '../../lib/complianceCompletionApi';

import {
  AccessUnavailable,
  Pager,
  Remote,
  Time,
} from './CompletionShared';

import {
  useCompletionWrite,
} from './useCompletionWrite';

function NotificationCard({
  notification,
  onChanged,
  onOpenCompliance,
  onOpenActions,
}: {
  notification: ComplianceNotification;
  onChanged: () => void;
  onOpenCompliance?: () => void;
  onOpenActions?: () => void;
}) {
  const { run, busy, blocked, error } =
    useCompletionWrite();

  return (
    <article
      className={`cx-card ${notification.is_read ? '' : 'cx-unread'}`}
    >
      <div className="cx-heading">
        <h2>{notification.title}</h2>

        <span className="badge">
          {notification.is_read ? 'Read' : 'Unread'}
        </span>
      </div>

      <p>{notification.message}</p>

      <p className="muted">
        {notification.entity_name === 'corrective_action'
          ? 'Corrective action'
          : 'Requirement'}
        {' '}#{notification.entity_id}
        {' '}· Original due date: {notification.due_date}
      </p>

      <p className="muted">
        Received: <Time value={notification.sent_at} />
      </p>

      <div className="cx-buttons">
        <button
          type="button"
          className="secondary"
          disabled={busy || blocked}
          onClick={() => {
            void run(async () => {
              await send(
                `${BASE}/notifications/${notification.notification_id}`,
                NotificationResultSchema,
                {
                  method: 'PATCH',
                  body: {
                    is_read: !notification.is_read,
                  },
                },
              );

              onChanged();
            });
          }}
        >
          {busy
            ? 'Saving…'
            : notification.is_read
              ? 'Mark unread'
              : 'Mark read'}
        </button>

        {notification.entity_name === 'compliance_requirement' &&
          onOpenCompliance && (
            <button
              type="button"
              className="secondary"
              onClick={onOpenCompliance}
            >
              Open compliance
            </button>
          )}

        {notification.entity_name === 'corrective_action' &&
          onOpenActions && (
            <button
              type="button"
              className="secondary"
              onClick={onOpenActions}
            >
              Open corrective actions
            </button>
          )}

        {blocked && (
          <button
            type="button"
            className="secondary"
            onClick={onChanged}
          >
            Refresh
          </button>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export default function NotificationsPage({
  businessId,
  permissions,
  onOpenCompliance,
  onOpenActions,
}: {
  businessId: number;
  permissions: string[];
  onOpenCompliance?: () => void;
  onOpenActions?: () => void;
}) {
  const [unread, setUnread] = useState(false);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  function refresh() {
    setOffset(0);
    setRevision((value) => value + 1);
  }

  if (!permissions.includes('notifications.read')) {
    return <AccessUnavailable />;
  }

  const path = query(`${BASE}/notifications`, {
    unread: String(unread),
    limit: 10,
    offset,
  });

  return (
    <div className="cx">
      <div className="cx-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Notifications</h1>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={refresh}
        >
          Refresh
        </button>
      </div>

      <label className="cx-checkbox">
        <input
          type="checkbox"
          checked={unread}
          onChange={(event) => {
            setUnread(event.target.checked);
            setOffset(0);
          }}
        />
        Show unread only
      </label>

      <Remote
        key={`${businessId}:${revision}`}
        path={path}
        schema={NotificationListSchema}
      >
        {(data) => (
          <>
            {!data.notifications.length && (
              <section className="cx-panel">
                No notifications to display.
              </section>
            )}

            {data.notifications.map((notification) => (
              <NotificationCard
                key={notification.notification_id}
                notification={notification}
                onChanged={refresh}
                onOpenCompliance={onOpenCompliance}
                onOpenActions={onOpenActions}
              />
            ))}

            <Pager
              pagination={data.pagination}
              onPage={setOffset}
            />
          </>
        )}
      </Remote>
    </div>
  );
}