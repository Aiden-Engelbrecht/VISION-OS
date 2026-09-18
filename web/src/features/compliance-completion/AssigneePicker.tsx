import { useState } from 'react';

import {
  MemberListSchema,
  query,
} from '../../lib/complianceCompletionApi';

import type {
  Member,
} from '../../lib/complianceCompletionApi';

import { Pager, Remote } from './CompletionShared';

export default function AssigneePicker({
  selectedId,
  onPick,
}: {
  selectedId: number;
  onPick: (member: Member) => void;
}) {
  const [offset, setOffset] = useState(0);

  const path = query('/api/businesses/members', {
    limit: 10,
    offset,
  });

  return (
    <div className="cx-assignees">
      <p>
        Selected user: <strong>#{selectedId}</strong>
      </p>

      <Remote path={path} schema={MemberListSchema}>
        {(data) => (
          <>
            <div className="cx-buttons">
              {data.members
                .filter((member) => member.is_active)
                .map((member) => (
                  <button
                    key={member.user_id}
                    type="button"
                    className={
                      selectedId === member.user_id
                        ? 'primary'
                        : 'secondary'
                    }
                    aria-pressed={
                      selectedId === member.user_id
                    }
                    onClick={() => onPick(member)}
                  >
                    {member.first_name} {member.last_name}
                    {' '}— #{member.user_id}
                  </button>
                ))}
            </div>

            {!data.members.some(
              (member) => member.is_active,
            ) && (
              <p className="muted">
                No active users on this page.
              </p>
            )}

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