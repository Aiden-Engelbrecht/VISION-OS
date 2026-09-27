import { useEffect, useState } from 'react';

import {
  MemberListSchema,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type { Member } from '../../lib/complianceCompletionApi';

import { Skeleton } from '../../components/ui/Skeleton';
import { Button } from '../../components/ui/Button';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; members: Member[]; total: number };

const PAGE_SIZE = 25;

export function AssigneePicker({
  selectedId,
  onPick,
}: {
  selectedId: number;
  onPick: (member: Member) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    send(
      query('/api/businesses/members', {
        limit: PAGE_SIZE,
        offset,
      }),
      MemberListSchema,
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'ready',
          members: data.members,
          total: data.pagination.total,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load members.',
        });
      });

    return () => controller.abort();
  }, [offset]);

  if (state.kind === 'loading') {
    return (
      <div className="actions__assignees">
        <Skeleton width="40%" height={12} />
        <Skeleton width="100%" height={40} />
        <Skeleton width="100%" height={40} />
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="actions__assignees">
        <p className="actions__error" role="alert">
          {state.message}
        </p>
      </div>
    );
  }

  const activeMembers = state.members.filter(
    (member) => member.is_active,
  );

  return (
    <div className="actions__assignees">
      <div className="actions__assignees-head">
        <span className="kicker">Assign to</span>
        <span className="text-small text-tertiary">
          {state.total} total
        </span>
      </div>

      {activeMembers.length === 0 ? (
        <p className="text-small text-tertiary">
          No active members on this page.
        </p>
      ) : (
        <div className="actions__assignees-list">
          {activeMembers.map((member) => {
            const selected = member.user_id === selectedId;

            return (
              <button
                key={member.user_id}
                type="button"
                className={
                  selected
                    ? 'actions__assignee is-selected'
                    : 'actions__assignee'
                }
                aria-pressed={selected}
                onClick={() => onPick(member)}
              >
                <div>
                  <div className="actions__assignee-name">
                    {member.first_name} {member.last_name}
                  </div>
                  <div className="actions__assignee-email">
                    {member.email}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {state.total > PAGE_SIZE && (
        <div className="row row-end row-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={offset === 0}
            onClick={() =>
              setOffset((value) =>
                Math.max(0, value - PAGE_SIZE),
              )
            }
          >
            Previous
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={offset + PAGE_SIZE >= state.total}
            onClick={() => setOffset((value) => value + PAGE_SIZE)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}