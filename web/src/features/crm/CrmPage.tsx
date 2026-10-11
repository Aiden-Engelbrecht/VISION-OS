import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  crmPath,
  customersResultSchema,
  overviewSchema,
} from '../../lib/crmApi';

import type {
  Customer,
} from '../../lib/crmApi';

import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

import CustomerDetail from './CustomerDetail';
import CustomerForm from './CustomerForm';
import CrmAudit from './CrmAudit';

import {
  CrmPagination,
  CrmQueryNotice,
} from './CrmShared';

import { useCrmQuery } from './useCrm';

import './crm.css';

type CrmPageProps = {
  businessId: number;
  businessName: string;
  permissions: string[];
};

type CrmView = 'clients' | 'audit';

const DEFAULT_LIMIT = 100;

export default function CrmPage(
  props: CrmPageProps,
) {
  if (!props.permissions.includes('crm.read')) {
    return (
      <section className="panel">
        <h1>CRM access unavailable</h1>

        <p>
          You do not have permission to view clients.
        </p>
      </section>
    );
  }

  return <CrmWorkspace {...props} />;
}

function CrmWorkspace({
  businessId,
  businessName,
  permissions,
}: CrmPageProps) {
  const [view, setView] =
    useState<CrmView>('clients');

  const [searchInput, setSearchInput] =
    useState('');

  const [searchQuery, setSearchQuery] =
    useState('');

  const [selectedId, setSelectedId] =
    useState<number | null>(null);

  const [creating, setCreating] =
    useState(false);

  const [showArchived, setShowArchived] =
    useState(false);

  const [activeOffset, setActiveOffset] =
    useState(0);

  const [activeLimit, setActiveLimit] =
    useState(DEFAULT_LIMIT);

  const [archivedOffset, setArchivedOffset] =
    useState(0);

  const [archivedLimit, setArchivedLimit] =
    useState(DEFAULT_LIMIT);

  const canManage =
    permissions.includes('crm.manage');

  const canAudit =
    permissions.includes('audit.read');

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setActiveOffset(0);
      setArchivedOffset(0);
    }, 250);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [searchInput]);

  const activeClientPath = useMemo(() => {
    if (view !== 'clients') {
      return null;
    }

    return crmPath('/customers', {
      q: searchQuery || undefined,
      active: 'true',
      follow_up: 'all',
      sort: 'name',
      limit: activeLimit,
      offset: activeOffset,
    });
  }, [
    activeLimit,
    activeOffset,
    searchQuery,
    view,
  ]);

  const archivedClientPath = useMemo(() => {
    if (view !== 'clients') {
      return null;
    }

    return crmPath('/customers', {
      q: searchQuery || undefined,
      active: 'false',
      follow_up: 'all',
      sort: 'name',
      limit: archivedLimit,
      offset: archivedOffset,
    });
  }, [
    archivedLimit,
    archivedOffset,
    searchQuery,
    view,
  ]);

  const overview = useCrmQuery(
    businessId,
    '/overview',
    overviewSchema,
  );

  const activeClients = useCrmQuery(
    businessId,
    activeClientPath,
    customersResultSchema,
  );

  const archivedClients = useCrmQuery(
    businessId,
    archivedClientPath,
    customersResultSchema,
  );

  useEffect(() => {
    if (
      view !== 'clients' ||
      creating ||
      selectedId !== null ||
      !activeClients.data ||
      activeClients.data.customers.length === 0
    ) {
      return;
    }

    setSelectedId(
      activeClients.data.customers[0].customer_id,
    );
  }, [
    activeClients.data,
    creating,
    selectedId,
    view,
  ]);

  useEffect(() => {
    if (
      selectedId === null ||
      !archivedClients.data
    ) {
      return;
    }

    const selectedClientIsArchived =
      archivedClients.data.customers.some(
        (client) =>
          client.customer_id === selectedId,
      );

    if (selectedClientIsArchived) {
      setShowArchived(true);
    }
  }, [
    archivedClients.data,
    selectedId,
  ]);

  function refreshWorkspace() {
    activeClients.reload();
    archivedClients.reload();
    overview.reload();
  }

  function openClient(clientId: number) {
    setCreating(false);
    setSelectedId(clientId);
  }

  function openCreateClient() {
    setSelectedId(null);
    setCreating(true);
  }

  function showClients() {
    setView('clients');
    setCreating(false);
  }

  function showAudit() {
    setView('audit');
    setCreating(false);
    setSelectedId(null);
  }

  const activeClientCount =
    overview.data?.customers.active_customers ?? 0;

  const archivedClientCount =
    overview.data?.customers.inactive_customers ?? 0;

  const followUpCount =
    overview.data?.customers.needs_follow_up ?? 0;

  const displayedArchivedCount =
    archivedClients.data?.pagination.total ??
    archivedClientCount;

  const shouldShowArchivedSection =
    archivedClients.loading ||
    Boolean(archivedClients.error) ||
    displayedArchivedCount > 0;

  return (
    <main className="crm-shell">
      <header className="crm-topbar">
        <div className="crm-topbar__main">
          <h1 className="crm-topbar__title">
            Client relationships
          </h1>

          <p className="crm-topbar__business">
            {businessName}
          </p>
        </div>

        <div className="crm-topbar__actions">
          {canAudit ? (
            <button
              type="button"
              className="crm-topbar__link"
              onClick={
                view === 'audit'
                  ? showClients
                  : showAudit
              }
            >
              {view === 'audit'
                ? 'Back to clients'
                : 'Audit history'}
            </button>
          ) : null}
        </div>
      </header>

      <CrmQueryNotice query={overview} />

      {overview.data ? (
        <div className="crm-summary">
          <span>
            <strong>
              {activeClientCount}
            </strong>{' '}
            active{' '}
            {activeClientCount === 1
              ? 'client'
              : 'clients'}

            {' · '}

            <strong>
              {followUpCount}
            </strong>{' '}
            need follow-up

            {' · '}

            <strong>
              {archivedClientCount}
            </strong>{' '}
            archived
          </span>
        </div>
      ) : null}

      {view === 'audit' ? (
        canAudit ? (
          <CrmAudit businessId={businessId} />
        ) : (
          <p className="crm-notice">
            You do not have permission to view the
            CRM audit history.
          </p>
        )
      ) : (
        <div className="crm-split">
          <aside
            className="crm-list"
            aria-label="Client list"
          >
            <div className="crm-list__search">
              <Input
                type="search"
                maxLength={200}
                placeholder="Search clients"
                aria-label="Search clients"
                value={searchInput}
                onChange={(event) => {
                  setSearchInput(
                    event.target.value,
                  );
                }}
              />
            </div>

            {canManage && !creating ? (
              <div className="crm-list__action">
                <Button
                  variant="secondary"
                  size="sm"
                  block
                  onClick={openCreateClient}
                >
                  + Create client
                </Button>
              </div>
            ) : null}

            <div className="crm-list__scroll">
              <CrmQueryNotice
                query={activeClients}
              />

              {activeClients.data ? (
                activeClients.data.customers.length >
                0 ? (
                  <ul className="crm-list__items">
                    {activeClients.data.customers.map(
                      (client) => (
                        <ClientListItem
                          key={client.customer_id}
                          client={client}
                          selected={
                            !creating &&
                            selectedId ===
                              client.customer_id
                          }
                          onSelect={() => {
                            openClient(
                              client.customer_id,
                            );
                          }}
                        />
                      ),
                    )}
                  </ul>
                ) : (
                  <div className="crm-list__empty">
                    <p>
                      {searchQuery
                        ? 'No active clients match your search.'
                        : displayedArchivedCount > 0
                          ? 'No active clients. Open Archived below to view previous clients.'
                          : 'No clients yet. Create your first client to get started.'}
                    </p>
                  </div>
                )
              ) : null}

              {activeClients.data &&
              activeClients.data.pagination.total >
                activeLimit ? (
                <div className="crm-list__inline-pagination">
                  <CrmPagination
                    pagination={
                      activeClients.data.pagination
                    }
                    onOffset={(nextOffset) => {
                      setActiveOffset(nextOffset);
                      setSelectedId(null);
                    }}
                    onLimit={(nextLimit) => {
                      setActiveLimit(nextLimit);
                      setActiveOffset(0);
                      setSelectedId(null);
                    }}
                  />
                </div>
              ) : null}

              {shouldShowArchivedSection ? (
                <details
                  className="crm-list__archived"
                  open={showArchived}
                  onToggle={(event) => {
                    setShowArchived(
                      event.currentTarget.open,
                    );
                  }}
                >
                  <summary className="crm-list__archived-summary">
                    <span>
                      Archived
                    </span>

                    <span className="crm-list__archived-count">
                      {displayedArchivedCount}
                    </span>
                  </summary>

                  <div className="crm-list__archived-body">
                    <CrmQueryNotice
                      query={archivedClients}
                    />

                    {archivedClients.data ? (
                      archivedClients.data.customers
                        .length > 0 ? (
                        <>
                          <ul className="crm-list__items crm-list__items--archived">
                            {archivedClients.data.customers.map(
                              (client) => (
                                <ClientListItem
                                  key={
                                    client.customer_id
                                  }
                                  client={client}
                                  selected={
                                    !creating &&
                                    selectedId ===
                                      client.customer_id
                                  }
                                  onSelect={() => {
                                    openClient(
                                      client.customer_id,
                                    );
                                  }}
                                />
                              ),
                            )}
                          </ul>

                          {archivedClients.data
                            .pagination.total >
                          archivedLimit ? (
                            <div className="crm-list__inline-pagination">
                              <CrmPagination
                                pagination={
                                  archivedClients.data
                                    .pagination
                                }
                                onOffset={
                                  setArchivedOffset
                                }
                                onLimit={(
                                  nextLimit,
                                ) => {
                                  setArchivedLimit(
                                    nextLimit,
                                  );
                                  setArchivedOffset(0);
                                }}
                              />
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <p className="crm-list__archived-empty">
                          No archived clients match
                          your search.
                        </p>
                      )
                    ) : null}
                  </div>
                </details>
              ) : null}
            </div>
          </aside>

          <section
            className="crm-detail"
            aria-label="Client details"
          >
            {creating ? (
              <div className="crm-detail-pane">
                <CustomerForm
                  businessId={businessId}
                  onSaved={(client) => {
                    setCreating(false);
                    setSelectedId(
                      client.customer_id,
                    );
                    refreshWorkspace();
                  }}
                  onCancel={() => {
                    setCreating(false);

                    if (
                      activeClients.data &&
                      activeClients.data.customers
                        .length > 0
                    ) {
                      setSelectedId(
                        activeClients.data
                          .customers[0]
                          .customer_id,
                      );
                    }
                  }}
                />
              </div>
            ) : selectedId !== null ? (
              <CustomerDetail
                key={selectedId}
                businessId={businessId}
                customerId={selectedId}
                canManage={canManage}
                onChanged={refreshWorkspace}
              />
            ) : (
              <div className="crm-detail__empty">
                <div>
                  <h2 className="crm-detail__empty-title">
                    Select a client
                  </h2>

                  <p className="crm-detail__empty-text">
                    Choose a client on the left to
                    view their details and interaction
                    history.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function ClientListItem({
  client,
  selected,
  onSelect,
}: {
  client: Customer;
  selected: boolean;
  onSelect: () => void;
}) {
  const primaryContact =
    client.contact_person ??
    client.email ??
    client.phone ??
    'No contact details';

  const metadata = [
    primaryContact,

    client.is_active &&
    client.needs_follow_up
      ? 'Needs follow-up'
      : null,

    !client.is_active
      ? 'Archived'
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li>
      <button
        type="button"
        className={
          selected
            ? 'crm-list__row is-selected'
            : 'crm-list__row'
        }
        aria-current={
          selected ? 'true' : undefined
        }
        title={client.customer_name}
        onClick={onSelect}
      >
        <span className="crm-list__name">
          {client.customer_name}
        </span>

        <span className="crm-list__framework-meta">
          <span
            className="crm-list__meta-dot"
            aria-hidden="true"
          />

          <span className="crm-list__meta-text">
            {metadata}
          </span>
        </span>
      </button>
    </li>
  );
}