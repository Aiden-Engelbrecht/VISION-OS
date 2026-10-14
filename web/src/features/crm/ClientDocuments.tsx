import {
  ChangeEvent,
  useRef,
  useState,
} from 'react';

import { supabase } from '../../lib/supabase';

import {
  clientDocumentsResultSchema,
  deleteClientDocument,
  downloadClientDocument,
  uploadClientDocument,
} from '../../lib/crmApi';

import type {
  ClientDocument,
  Customer,
} from '../../lib/crmApi';

import { CrmQueryNotice } from './CrmShared';
import { useCrmQuery } from './useCrm';

const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;

const ACCEPTED_DOCUMENT_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

function isAcceptedDocument(file: File): boolean {
  const lowerName = file.name.toLowerCase();

  return (
    ACCEPTED_DOCUMENT_TYPES.includes(
      file.type as (typeof ACCEPTED_DOCUMENT_TYPES)[number],
    ) ||
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.docx')
  );
}

function documentKind(document: ClientDocument): string {
  return document.file_type === 'application/pdf'
    ? 'PDF document'
    : 'Word document';
}

export default function ClientDocuments({
  businessId,
  customer,
  canManage,
}: {
  businessId: number;
  customer: Customer;
  canManage: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);

  const [documentsExpanded, setDocumentsExpanded] =
    useState(false);

  const [openingDocumentId, setOpeningDocumentId] = useState<
    number | null
  >(null);

  const [deletingDocumentId, setDeletingDocumentId] = useState<
    number | null
  >(null);

  const [actionError, setActionError] = useState<string | null>(
    null,
  );

  const query = useCrmQuery(
    businessId,
    `/customers/${customer.customer_id}/documents`,
    clientDocumentsResultSchema,
  );

  const documents = query.data?.documents ?? [];

  const hasDocuments = documents.length > 0;

  function openFilePicker(): void {
    setActionError(null);
    fileInputRef.current?.click();
  }

  async function handleUpload(
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0];

    event.target.value = '';

    if (!file) {
      return;
    }

    setActionError(null);

    if (!isAcceptedDocument(file)) {
      setActionError(
        'Only PDF and Microsoft Word (.docx) documents can be uploaded.',
      );
      return;
    }

    if (file.size > MAX_DOCUMENT_SIZE) {
      setActionError(
        'This document is too large. The maximum upload size is 10 MB.',
      );
      return;
    }

    try {
      setUploading(true);

      await uploadClientDocument(
        businessId,
        customer.customer_id,
        file,
      );

      setDocumentsExpanded(true);
      query.reload();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The document could not be uploaded. Please try again.',
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(
    document: ClientDocument,
  ): Promise<void> {
    setActionError(null);

    try {
      await downloadClientDocument(
        document.customer_id,
        document,
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The document could not be downloaded.',
      );
    }
  }

  async function handleDelete(
    document: ClientDocument,
  ): Promise<void> {
    const confirmed = window.confirm(
      `Delete "${document.file_name}" permanently? This cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    setActionError(null);

    try {
      setDeletingDocumentId(
        document.client_document_id,
      );

      await deleteClientDocument(
        businessId,
        customer.customer_id,
        document,
      );

      query.reload();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The document could not be deleted. Please try again.',
      );
    } finally {
      setDeletingDocumentId(null);
    }
  }

  async function handleView(
    document: ClientDocument,
  ): Promise<void> {
    setActionError(null);

    const previewWindow = window.open('', '_blank');

    if (!previewWindow) {
      setActionError(
        'Your browser blocked the document preview. Please allow pop-ups and try again.',
      );
      return;
    }

    previewWindow.document.title = document.file_name;

    previewWindow.document.body.innerHTML = `
      <main style="
        min-height: 100vh;
        display: grid;
        place-items: center;
        margin: 0;
        padding: 24px;
        color: #253047;
        background: #f7f8fb;
        font-family: Arial, sans-serif;
      ">
        <p>Opening document…</p>
      </main>
    `;

    try {
      setOpeningDocumentId(
        document.client_document_id,
      );

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !sessionData.session) {
        throw new Error(
          'Your session has expired. Please sign in again.',
        );
      }

      const response = await fetch(
        `/api/crm/customers/${document.customer_id}/documents/${document.client_document_id}/download`,
        {
          headers: {
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
        },
      );

      if (!response.ok) {
        const body = await response
          .json()
          .catch(() => null);

        throw new Error(
          body?.error ??
            body?.message ??
            'The document could not be opened.',
        );
      }

      const fileBlob = await response.blob();

      const objectUrl = URL.createObjectURL(
        new Blob([fileBlob], {
          type: document.file_type,
        }),
      );

      previewWindow.location.replace(objectUrl);

      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 60_000);
    } catch (error) {
      previewWindow.close();

      setActionError(
        error instanceof Error
          ? error.message
          : 'The document could not be opened.',
      );
    } finally {
      setOpeningDocumentId(null);
    }
  }

  return (
    <section className="crm-card crm-client-documents">
      <header className="crm-card__heading crm-client-documents__heading">
        {hasDocuments ? (
          <button
            className="crm-client-documents__drawer-toggle"
            type="button"
            aria-expanded={documentsExpanded}
            aria-controls="client-documents-drawer"
            onClick={() =>
              setDocumentsExpanded((expanded) => !expanded)
            }
          >
            <span className="crm-client-documents__drawer-copy">
              <span className="crm-client-documents__drawer-title">
                Documents
              </span>

              <span className="crm-client-documents__drawer-subtitle">
                {documents.length} document
                {documents.length === 1 ? '' : 's'}
              </span>
            </span>

            <span
              className="crm-client-documents__drawer-icon"
              aria-hidden="true"
            >
             ⌄
            </span>
          </button>
        ) : (
          <div>
            <h3 className="crm-card__title">Documents</h3>

            <p className="crm-card__subtitle">
              Store important client PDF and Word documents securely.
            </p>
          </div>
        )}

        {canManage && (
          <div className="crm-client-documents__upload">
            <input
              ref={fileInputRef}
              className="crm-client-documents__input"
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => void handleUpload(event)}
            />

            <button
              className="secondary"
              type="button"
              disabled={uploading}
              onClick={openFilePicker}
            >
              {uploading ? 'Uploading…' : 'Add document'}
            </button>
          </div>
        )}
      </header>

      <CrmQueryNotice query={query} />

      {actionError && (
        <p
          className="crm-form-error"
          role="alert"
        >
          {actionError}
        </p>
      )}

      {!query.loading && !hasDocuments && (
        <p className="crm-client-documents__empty">
          No documents have been added for this client yet.
        </p>
      )}

      {hasDocuments && documentsExpanded && (
        <div
          id="client-documents-drawer"
          className="crm-client-documents__drawer-body"
        >
          <p className="crm-client-documents__drawer-description">
            Store important client PDF and Word documents securely.
          </p>

          <div className="crm-document-list">
            {documents.map((document) => (
              <article
                key={document.client_document_id}
                className="crm-document-list__item"
              >
                <div className="crm-document-list__icon">
                  {document.file_type === 'application/pdf'
                    ? 'PDF'
                    : 'DOC'}
                </div>

                <div className="crm-document-list__content">
                  <h4 className="crm-document-list__name">
                    {document.file_name}
                  </h4>

                  <p className="crm-document-list__meta">
                    {documentKind(document)}
                    {document.uploaded_by_name
                      ? ` · Added by ${document.uploaded_by_name}`
                      : ''}
                  </p>
                </div>

                <div className="crm-document-list__actions">
                  <button
                    className="crm-document-list__view"
                    type="button"
                    disabled={
                      openingDocumentId ===
                      document.client_document_id
                    }
                    onClick={() =>
                      void handleView(document)
                    }
                  >
                    {openingDocumentId ===
                    document.client_document_id
                      ? 'Opening…'
                      : 'View'}
                  </button>

                  <button
                    className="crm-document-list__download"
                    type="button"
                    onClick={() =>
                      void handleDownload(document)
                    }
                  >
                    Download
                  </button>

                  {canManage && (
                    <button
                      className="crm-document-list__download"
                      type="button"
                      disabled={
                        deletingDocumentId ===
                        document.client_document_id
                      }
                      onClick={() =>
                        void handleDelete(document)
                      }
                    >
                      {deletingDocumentId ===
                      document.client_document_id
                        ? 'Deleting…'
                        : 'Delete'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}