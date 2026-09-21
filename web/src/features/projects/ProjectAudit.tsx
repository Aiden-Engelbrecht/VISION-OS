import { useState } from 'react';

import {
  AuditListSchema,
  label,
  PM_BASE,
  pmQuery,
} from '../../lib/projectsApi';

import { Filters, Pager, Remote, Stamp } from './ProjectShared';

export default function ProjectAudit({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [offset, setOffset] = useState(0);

  return (
    <section>
      <div className="pm-heading">
        <h2>Project audit history</h2>
        <button type="button" className="secondary" onClick={onChanged}>
          Refresh
        </button>
      </div>

      <Filters
        fields={[
          {
            name: 'entity_name',
            label: 'Record type',
            options: ['project', 'task', 'task_dependency', 'time_entry'],
          },
          { name: 'entity_id', label: 'Record ID', type: 'number' },
          {
            name: 'action',
            label: 'Action',
            options: ['CREATE', 'UPDATE', 'DELETE'],
          },
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
        }}
      />

      <p className="muted">
        Select a record type when filtering by record ID.
      </p>

      <Remote
        key={revision}
        path={pmQuery(`${PM_BASE}/audit`, {
          ...filters,
          limit: 20,
          offset,
        })}
        schema={AuditListSchema}
      >
        {(data) => (
          <>
            {data.events.length === 0 && (
              <p className="pm-panel">No matching audit events.</p>
            )}

            <div className="pm-table-scroll">
              <table className="pm-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Record</th>
                    <th>Description</th>
                  </tr>
                </thead>

                <tbody>
                  {data.events.map((event) => (
                    <tr key={event.audit_log_id}>
                      <td><Stamp value={event.action_date} /></td>
                      <td>{event.actor_name || 'System / unavailable actor'}</td>
                      <td>{event.action}</td>
                      <td>{label(event.entity_name)} #{event.entity_id}</td>
                      <td>{event.description || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pager pagination={data.pagination} onChange={setOffset} />
          </>
        )}
      </Remote>
    </section>
  );
}