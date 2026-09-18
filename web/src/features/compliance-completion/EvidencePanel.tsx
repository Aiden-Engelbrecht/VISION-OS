import { useRef, useState } from 'react';

import {
  BASE,
  CancelResultSchema,
  DocumentListSchema,
  DocumentResultSchema,
  UploadResultSchema,
  downloadEvidence,
  messageOf,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  EvidenceDocument,
} from '../../lib/complianceCompletionApi';

import {
  FilterBar,
  Pager,
  Remote,
  Time,
} from './CompletionShared';

import {
  useCompletionWrite,
} from './useCompletionWrite';

function UploadForm({
  requirementId,
  rootDocumentId,
  onSaved,
  onClose,
}: {
  requirementId: number;
  rootDocumentId?: number;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());

  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reservationId, setReservationId] =
    useState<number | null>(null);

  const lock = useRef(false);

  async function upload() {
    if (!file || lock.current) return;

    if (
      ![
        'application/pdf',
        'image/png',
        'image/jpeg',
      ].includes(file.type)
    ) {
      setError('Choose a PDF, PNG or JPEG.');
      return;
    }

    if (file.size < 1 || file.size > 10485760) {
      setError('Choose a non-empty file up to 10 MiB.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setStarted(true);
    setError('');

    try {
      const prepared = await send(
        `${BASE}/documents/prepare`,
        DocumentResultSchema,
        {
          method: 'POST',

          body: {
            requirement_id: requirementId,
            file_name: file.name,
            file_type: file.type,
            expected_bytes: file.size,
            request_id: requestId,

            ...(rootDocumentId === undefined
              ? {}
              : { root_document_id: rootDocumentId }),
          },
        },
      );

      const document = prepared.document;
      setReservationId(document.document_id);

      if (document.upload_state === 'ready') {
        onSaved();
        return;
      }

      if (document.upload_state === 'cancelled') {
        throw new Error(
          'This upload was cancelled. Close this form and start a new upload.',
        );
      }

      const complete = () =>
        send(
          `${BASE}/documents/${document.document_id}/complete`,
          DocumentResultSchema,
          {
            method: 'POST',
            body: {},
          },
        );

      try {
        await send(
          `${BASE}/documents/${document.document_id}/content`,
          UploadResultSchema,
          {
            method: 'PUT',
            file,
          },
        );
      } catch (uploadError) {
        // A previous attempt may already have uploaded
        // the bytes. Check completion before retrying.
        try {
          await complete();
          onSaved();
          return;
        } catch (completionError) {
            throw new Error(
                `Upload could not be confirmed. Upload: ${messageOf(uploadError)} Completion: ${messageOf(completionError)} You can retry this upload, or close and inspect your pending uploads.`,
                { cause: completionError },
            );
        }
      }

      await complete();
      onSaved();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="cx-panel">
      <h3>
        {rootDocumentId
          ? `Upload a new version of document #${rootDocumentId}`
          : 'Upload evidence'}
      </h3>

      <p className="muted">
        PDF, PNG or JPEG. Maximum 10 MiB.
      </p>

      <label>
        Evidence file
        <input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          disabled={busy || started}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setError('');
          }}
        />
      </label>

      {file && (
        <p>
          {file.name} — {(file.size / 1024).toFixed(1)} KiB
        </p>
      )}

      {reservationId && (
        <p className="muted">
          Upload reference: #{reservationId}
        </p>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="cx-buttons">
        <button
          type="button"
          className="primary"
          disabled={!file || busy}
          onClick={() => void upload()}
        >
          {busy
            ? 'Uploading…'
            : started
              ? 'Retry this upload'
              : 'Upload'}
        </button>

        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onClose}
        >
          Close
        </button>
      </div>

      {started && (
        <p className="muted">
          Closing does not delete a pending reservation.
          Use “All states” below to inspect or cancel it.
        </p>
      )}
    </section>
  );
}

function EvidenceRow({
  document,
  currentUserId,
  canManage,
  frameworkActive,
  onVersion,
  onChanged,
}: {
  document: EvidenceDocument;
  currentUserId: number;
  canManage: boolean;
  frameworkActive: boolean;
  onVersion: (rootId: number) => void;
  onChanged: () => void;
}) {
  const { run, busy, blocked, error } =
    useCompletionWrite();

  const [notice, setNotice] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const own =
    document.uploaded_by === currentUserId;

  async function download() {
    if (downloading) return;

    setDownloading(true);
    setDownloadError('');

    try {
      await downloadEvidence(document);
    } catch (cause) {
      setDownloadError(messageOf(cause));
    } finally {
      setDownloading(false);
    }
  }

  function cancel() {
    void run(async () => {
      const result = await send(
        `${BASE}/documents/${document.document_id}/cancel`,
        CancelResultSchema,
        {
          method: 'POST',
          body: {},
        },
      );

      if (result.cleanup_pending) {
        setNotice(
          'The reservation is cancelled, but file cleanup is pending. Refresh, then use Retry cleanup.',
        );
      } else {
        onChanged();
      }
    });
  }

  return (
    <article className="cx-card">
      <div className="cx-heading">
        <div>
          <h3>{document.file_name}</h3>

          <p className="muted">
            Document #{document.document_id}
            {' '}· Series #{document.root_document_id}
            {' '}· Version {document.version_number}
          </p>
        </div>

        <span className="badge">
          {document.upload_state}
        </span>
      </div>

      <p>
        Uploaded: <Time value={document.uploaded_at} />
      </p>

      {document.upload_state === 'pending' && (
        <p className="muted">
          Reservation expires:{' '}
          <Time value={document.expires_at} />
        </p>
      )}

      <div className="cx-buttons">
        {document.upload_state === 'ready' && (
          <>
            <button
              type="button"
              className="secondary"
              disabled={downloading}
              onClick={() => void download()}
            >
              {downloading ? 'Downloading…' : 'Download'}
            </button>

            {canManage && frameworkActive && (
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  onVersion(document.root_document_id)
                }
              >
                Upload new version
              </button>
            )}
          </>
        )}

        {canManage &&
          own &&
          document.upload_state === 'pending' && (
            <>
              <button
                type="button"
                className="secondary"
                disabled={
                  busy || blocked || !frameworkActive
                }
                onClick={() => {
                  void run(async () => {
                    await send(
                      `${BASE}/documents/${document.document_id}/complete`,
                      DocumentResultSchema,
                      {
                        method: 'POST',
                        body: {},
                      },
                    );

                    onChanged();
                  });
                }}
              >
                Finish uploaded file
              </button>

              <button
                type="button"
                className="secondary"
                disabled={busy || blocked}
                onClick={cancel}
              >
                Cancel pending upload
              </button>
            </>
          )}

        {canManage &&
          own &&
          document.upload_state === 'cancelled' && (
            <button
              type="button"
              className="secondary"
              disabled={busy || blocked}
              onClick={cancel}
            >
              Retry cleanup
            </button>
          )}

        {(blocked || notice) && (
          <button
            type="button"
            className="secondary"
            onClick={onChanged}
          >
            Refresh evidence
          </button>
        )}
      </div>

      {notice && <p role="status">{notice}</p>}

      {(error || downloadError) && (
        <p className="error" role="alert">
          {error || downloadError}
        </p>
      )}
    </article>
  );
}

export default function EvidencePanel({
  requirementId,
  requirementTitle,
  currentUserId,
  permissions,
  frameworkActive,
  onClose,
}: {
  requirementId: number;
  requirementTitle: string;
  currentUserId: number;
  permissions: string[];
  frameworkActive: boolean;
  onClose: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] =
    useState<Record<string, string>>({});

  const [upload, setUpload] = useState<
    null | { rootId?: number }
  >(null);

  const canRead = permissions.includes(
    'compliance.documents.read',
  );

  const canManage = permissions.includes(
    'compliance.documents.manage',
  );

  function refresh() {
    setUpload(null);
    setOffset(0);
    setRevision((value) => value + 1);
  }

  if (!canRead) return null;

  const path = query(`${BASE}/documents`, {
    requirement_id: requirementId,
    limit: 10,
    offset,
    state: filters.state || 'ready',
    root_document_id: filters.root_document_id,
  });

  return (
    <section className="cx-panel">
      <div className="cx-heading">
        <div>
          <p className="eyebrow">EVIDENCE</p>
          <h2>{requirementTitle}</h2>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={onClose}
        >
          Close evidence
        </button>
      </div>

      <div className="cx-buttons">
        {canManage && frameworkActive && !upload && (
          <button
            type="button"
            className="primary"
            onClick={() => setUpload({})}
          >
            Upload evidence
          </button>
        )}

        {!upload && (
          <button
            type="button"
            className="secondary"
            onClick={refresh}
          >
            Refresh
          </button>
        )}
      </div>

      {!frameworkActive && (
        <p className="muted">
          This framework is inactive. Existing evidence
          remains available to download.
        </p>
      )}

      {upload && (
        <UploadForm
          requirementId={requirementId}
          rootDocumentId={upload.rootId}
          onSaved={refresh}
          onClose={refresh}
        />
      )}

      {!upload && (
        <>
          <FilterBar
            fields={[
              {
                name: 'state',
                label: 'Upload state',
                options: [
                  { value: 'ready', label: 'Ready' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'cancelled', label: 'Cancelled' },
                  { value: 'all', label: 'All states' },
                ],
              },
              {
                name: 'root_document_id',
                label: 'Document series ID',
                type: 'number',
              },
            ]}
            onApply={(values) => {
              setFilters(values);
              setOffset(0);
            }}
          />

          <Remote
            key={revision}
            path={path}
            schema={DocumentListSchema}
          >
            {(data) => (
              <>
                {!data.documents.length && (
                  <p className="muted">
                    No evidence matches these filters.
                  </p>
                )}

                {data.documents.map((document) => (
                  <EvidenceRow
                    key={document.document_id}
                    document={document}
                    currentUserId={currentUserId}
                    canManage={canManage}
                    frameworkActive={frameworkActive}
                    onVersion={(rootId) =>
                      setUpload({ rootId })
                    }
                    onChanged={refresh}
                  />
                ))}

                <Pager
                  pagination={data.pagination}
                  onPage={setOffset}
                />
              </>
            )}
          </Remote>
        </>
      )}
    </section>
  );
}