import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  useNavigate,
  useParams,
} from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Panel } from '../../components/ui/Panel';
import { Skeleton } from '../../components/ui/Skeleton';
import { StatusDot } from '../../components/ui/StatusDot';

import {
  ComplianceIntelligenceApiError,
  adoptFrameworkTemplate,
  unadoptFrameworkTemplate,
  verifyFrameworkVersion,
} from '../../lib/complianceIntelligenceApi';

import { FrameworkCard } from './FrameworkCard';
import { FrameworkDetailPanel } from './FrameworkDetailPanel';

import {
  useFrameworkCatalogue,
} from './useFrameworkCatalogue';

import type {
  CatalogueEntry,
} from './useFrameworkCatalogue';

export function FrameworksTab({
  onRecordAssessment,
  permissions,
}: {
  onRecordAssessment: (
    frameworkId: number,
    requirementId: number,
  ) => void;
  permissions: string[];
}) {
  const canVerify = permissions.includes(
    'compliance.frameworks.manage',
  );

  /*
   * Only users with framework management permission may request
   * draft catalogue entries. Other users receive the verified
   * catalogue and never call the restricted drafts endpoint.
   */
  const { state, reload } =
    useFrameworkCatalogue(canVerify);

  const [search, setSearch] = useState('');

  const navigate = useNavigate();

  const {
    versionId: versionIdParam,
  } = useParams<{
    versionId: string;
  }>();

  const selectedVersionId = versionIdParam
    ? Number(versionIdParam)
    : null;

  const templates = useMemo(
    () =>
      state.kind === 'ready'
        ? state.templates
        : [],
    [state],
  );

  const filtered = useMemo(() => {
    const query = search
      .trim()
      .toLowerCase();

    if (!query) {
      return templates;
    }

    return templates.filter(
      (template) =>
        template.framework_name
          .toLowerCase()
          .includes(query) ||
        template.authority
          .toLowerCase()
          .includes(query),
    );
  }, [templates, search]);

  const selected = useMemo(
    () =>
      templates.find(
        (template) =>
          template.version_id === selectedVersionId,
      ) ?? null,
    [templates, selectedVersionId],
  );

  useEffect(() => {
    if (!selected) {
      return;
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        navigate('/nerve');
      }
    }

    document.addEventListener(
      'keydown',
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      );
    };
  }, [selected, navigate]);

  function openFramework(
    versionId: number,
  ) {
    navigate(`/nerve/frameworks/${versionId}`);
  }

  function closeDrawer() {
    navigate('/nerve');
  }

  if (state.kind === 'loading') {
    return (
      <div className="nerve-catalogue">
        <div className="nerve-catalogue__grid">
          {Array.from(
            { length: 6 },
            (_, index) => (
              <div
                className="nerve-card"
                key={index}
              >
                <Skeleton
                  width="40%"
                  height={11}
                />

                <Skeleton
                  width="80%"
                  height={20}
                />

                <Skeleton
                  width="100%"
                  height={12}
                />

                <Skeleton
                  width="60%"
                  height={12}
                />
              </div>
            ),
          )}
        </div>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <Panel>
        <EmptyState
          title="Could not load the framework catalogue"
          description={state.message}
          action={
            <Button
              variant="secondary"
              onClick={reload}
            >
              Try again
            </Button>
          }
        />
      </Panel>
    );
  }

  return (
    <>
      <div className="nerve-catalogue">
        <header className="nerve-catalogue__header">
          <div>
            <h2 className="nerve-catalogue__title">
              Frameworks
            </h2>

            <p className="nerve-catalogue__subtitle">
              Adopt a framework to track your compliance.
              Your progress is measured against the source
              standard.
            </p>
          </div>

          <div className="nerve-catalogue__search">
            <Input
              type="search"
              placeholder="Search frameworks"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
          </div>
        </header>

        {filtered.length === 0 ? (
          <Panel>
            <EmptyState
              title={
                search.trim()
                  ? 'No frameworks match'
                  : 'No frameworks available'
              }
              description={
                search.trim()
                  ? 'Try a different search term.'
                  : 'The framework catalogue is empty.'
              }
            />
          </Panel>
        ) : (
          <div className="nerve-catalogue__grid">
            {filtered.map((entry) => (
              <FrameworkCard
                key={entry.version_id}
                entry={entry}
                selected={
                  selectedVersionId ===
                  entry.version_id
                }
                onSelect={() => {
                  if (
                    selectedVersionId ===
                    entry.version_id
                  ) {
                    closeDrawer();
                    return;
                  }

                  openFramework(
                    entry.version_id,
                  );
                }}
              />
            ))}
          </div>
        )}
      </div>

      <Drawer
        open={selected !== null}
        title={
          selected
            ? selected.framework_name
            : 'Framework'
        }
        subtitle={
          selected
            ? selected.authority
            : undefined
        }
        onClose={closeDrawer}
      >
        {selected ? (
          <FrameworkDrawerContent
            entry={selected}
            canVerify={canVerify}
            onVerifyComplete={reload}
            onAdopted={reload}
            onUnadopted={reload}
            onRecordAssessment={
              onRecordAssessment
            }
          />
        ) : null}
      </Drawer>
    </>
  );
}

function FrameworkDrawerContent({
  entry,
  canVerify,
  onVerifyComplete,
  onAdopted,
  onUnadopted,
  onRecordAssessment,
}: {
  entry: CatalogueEntry;
  canVerify: boolean;
  onVerifyComplete: () => void;
  onAdopted: () => void;
  onUnadopted: () => void;
  onRecordAssessment: (
    frameworkId: number,
    requirementId: number,
  ) => void;
}) {
  const navigate = useNavigate();

  const [verifying, setVerifying] =
    useState(false);

  const [verifyError, setVerifyError] =
    useState('');

  const [confirmVerify, setConfirmVerify] =
    useState(false);

  const [adopting, setAdopting] =
    useState(false);

  const [adoptError, setAdoptError] =
    useState('');

  const [confirmAdopt, setConfirmAdopt] =
    useState(false);

  const [unadopting, setUnadopting] =
    useState(false);

  const [unadoptError, setUnadoptError] =
    useState('');

  const [
    confirmUnadopt,
    setConfirmUnadopt,
  ] = useState(false);

  async function verify() {
    if (verifying) {
      return;
    }

    setVerifying(true);
    setVerifyError('');

    try {
      await verifyFrameworkVersion(
        entry.version_id,
      );

      setConfirmVerify(false);
      onVerifyComplete();
    } catch (error) {
      setVerifyError(
        error instanceof
          ComplianceIntelligenceApiError
          ? error.message
          : 'Could not verify this version.',
      );
    } finally {
      setVerifying(false);
    }
  }

  async function adopt() {
    if (adopting) {
      return;
    }

    setAdopting(true);
    setAdoptError('');

    try {
      await adoptFrameworkTemplate(
        entry.version_id,
      );

      setConfirmAdopt(false);
      onAdopted();
    } catch (error) {
      setAdoptError(
        error instanceof
          ComplianceIntelligenceApiError
          ? error.message
          : 'Could not adopt this framework.',
      );
    } finally {
      setAdopting(false);
    }
  }

  async function unadopt() {
    if (unadopting) {
      return;
    }

    setUnadopting(true);
    setUnadoptError('');

    try {
      await unadoptFrameworkTemplate(
        entry.version_id,
      );

      setConfirmUnadopt(false);
      onUnadopted();
    } catch (error) {
      setUnadoptError(
        error instanceof
          ComplianceIntelligenceApiError
          ? error.message
          : 'Could not unadopt this framework.',
      );
    } finally {
      setUnadopting(false);
    }
  }

  if (
    confirmUnadopt &&
    entry.adopted_framework_id
  ) {
    return (
      <div className="framework-drawer">
        <div className="framework-drawer__confirm framework-drawer__confirm--danger">
          <p>
            Unadopt{' '}
            <strong>
              {entry.framework_name}
            </strong>
            ?
          </p>

          <p className="framework-drawer__confirm-note">
            This will:
          </p>

          <ul>
            <li>
              Archive the framework in your
              business. It will disappear from
              Compliance.
            </li>

            <li>
              Preserve all assessment history,
              evidence documents, and corrective
              actions.
            </li>

            <li>
              Allow you to re-adopt this framework
              later—the archived copy stays as a
              historical record.
            </li>
          </ul>

          <p className="framework-drawer__confirm-note">
            Nothing is deleted. All records remain
            available in the audit trail.
          </p>

          {unadoptError ? (
            <p
              className="framework-drawer__error"
              role="alert"
            >
              {unadoptError}
            </p>
          ) : null}

          <div className="framework-drawer__actions">
            <Button
              variant="danger"
              loading={unadopting}
              onClick={() => {
                void unadopt();
              }}
            >
              Unadopt framework
            </Button>

            <Button
              variant="secondary"
              disabled={unadopting}
              onClick={() => {
                setConfirmUnadopt(false);
                setUnadoptError('');
              }}
            >
              Keep it
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (confirmAdopt) {
    return (
      <div className="framework-drawer">
        <div className="framework-drawer__confirm">
          <p>
            Adopt{' '}
            <strong>
              {entry.framework_name}
            </strong>
            ?
          </p>

          <p className="framework-drawer__confirm-note">
            This will:
          </p>

          <ul>
            <li>
              Create {entry.requirements_count}{' '}
              requirements in your business.
            </li>

            <li>
              Copy the source citation on each
              requirement.
            </li>

            <li>
              Enable you to record assessments
              against each requirement.
            </li>

            <li>
              Leave the source template unchanged
              so you can compare against it.
            </li>
          </ul>

          <p className="framework-drawer__confirm-note">
            You can unadopt later if you no longer
            need it. Assessment history is
            preserved.
          </p>

          {adoptError ? (
            <p
              className="framework-drawer__error"
              role="alert"
            >
              {adoptError}
            </p>
          ) : null}

          <div className="framework-drawer__actions">
            <Button
              variant="primary"
              loading={adopting}
              onClick={() => {
                void adopt();
              }}
            >
              Adopt framework
            </Button>

            <Button
              variant="secondary"
              disabled={adopting}
              onClick={() => {
                setConfirmAdopt(false);
                setAdoptError('');
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (
    entry.already_adopted &&
    entry.adopted_framework_id
  ) {
    const adoptedFrameworkId =
      entry.adopted_framework_id;

    return (
      <div className="framework-drawer">
        <FrameworkDetailPanel
          key={adoptedFrameworkId}
          frameworkId={adoptedFrameworkId}
          onRecordAssessment={(
            requirementId,
          ) => {
            onRecordAssessment(
              adoptedFrameworkId,
              requirementId,
            );
          }}
        />

        <div className="framework-drawer__actions framework-drawer__actions--split">
          <Button
            variant="secondary"
            onClick={() => {
              navigate(
                `/compliance/frameworks/${adoptedFrameworkId}`,
              );
            }}
          >
            Manage in Compliance
          </Button>

          <Button
            variant="ghost"
            onClick={() => {
              setConfirmUnadopt(true);
            }}
          >
            Unadopt
          </Button>
        </div>
      </div>
    );
  }

  const statusTone =
    entry.review_status === 'verified'
      ? 'success'
      : entry.review_status === 'retired'
        ? 'neutral'
        : 'warning';

  const statusLabel =
    entry.review_status === 'verified'
      ? 'Verified'
      : entry.review_status === 'retired'
        ? 'Retired'
        : 'Draft';

  const typeLabel =
    entry.framework_type === 'statutory'
      ? 'Statutory'
      : entry.framework_type ===
          'governance_code'
        ? 'Governance code'
        : entry.framework_type === 'standard'
          ? 'Standard'
          : 'Voluntary';

  const canAdopt =
    entry.review_status === 'verified';

  const canBeVerified =
    entry.review_status === 'draft' &&
    canVerify;

  return (
    <div className="framework-drawer">
      <div className="framework-drawer__meta">
        <div className="framework-drawer__meta-item">
          <span className="kicker">
            Type
          </span>

          <span className="framework-drawer__meta-value">
            {typeLabel}
          </span>
        </div>

        <div className="framework-drawer__meta-item">
          <span className="kicker">
            Status
          </span>

          <StatusDot tone={statusTone}>
            {statusLabel}
          </StatusDot>
        </div>

        <div className="framework-drawer__meta-item">
          <span className="kicker">
            Version
          </span>

          <span className="framework-drawer__meta-value">
            {entry.version_label}
          </span>
        </div>

        <div className="framework-drawer__meta-item">
          <span className="kicker">
            Requirements
          </span>

          <span className="framework-drawer__meta-value">
            {entry.requirements_count}
          </span>
        </div>
      </div>

      <section className="framework-drawer__section">
        <span className="kicker">
          Description
        </span>

        <p>{entry.description}</p>
      </section>

      <section className="framework-drawer__section">
        <span className="kicker">
          Applicability
        </span>

        <p className="framework-drawer__applicability">
          {entry.applicability_notes}
        </p>
      </section>

      <section className="framework-drawer__section">
        <span className="kicker">
          Source
        </span>

        <p>
          <a
            href={entry.source_document_url}
            target="_blank"
            rel="noreferrer noopener"
            className="framework-drawer__link"
          >
            {entry.source_citation}
          </a>
        </p>
      </section>

      {entry.review_status === 'draft' ? (
        <p className="framework-drawer__notice">
          This framework is still in draft. Until
          it is verified, it cannot be adopted.
          Verifying confirms that the requirement
          summaries have been reviewed against the
          source document and that reuse rights
          have been checked.
        </p>
      ) : null}

      {verifyError ? (
        <p
          className="framework-drawer__error"
          role="alert"
        >
          {verifyError}
        </p>
      ) : null}

      {confirmVerify && canBeVerified ? (
        <div className="framework-drawer__confirm">
          <p>
            Verify{' '}
            <strong>
              {entry.framework_name}
            </strong>{' '}
            version{' '}
            <strong>
              {entry.version_label}
            </strong>
            ?
          </p>

          <p className="framework-drawer__confirm-note">
            This will:
          </p>

          <ul>
            <li>
              Mark the version as reviewed and
              available for adoption.
            </li>

            <li>
              Retire any previous current version
              of this framework.
            </li>

            <li>
              Record you as the reviewer with the
              current timestamp.
            </li>
          </ul>

          <p className="framework-drawer__confirm-note">
            You are asserting that you have checked
            the requirement summaries against the
            source and that reuse rights are cleared.
          </p>

          <div className="framework-drawer__actions">
            <Button
              variant="primary"
              loading={verifying}
              onClick={() => {
                void verify();
              }}
            >
              Confirm verification
            </Button>

            <Button
              variant="secondary"
              disabled={verifying}
              onClick={() => {
                setConfirmVerify(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {!confirmVerify ? (
        <div className="framework-drawer__actions">
          {canBeVerified ? (
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmVerify(true);
              }}
            >
              Verify this version
            </Button>
          ) : null}

          {canAdopt ? (
            <Button
              variant="primary"
              onClick={() => {
                setConfirmAdopt(true);
              }}
            >
              Adopt framework
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}